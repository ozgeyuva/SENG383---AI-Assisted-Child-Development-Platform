const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');
const { saveAiSummary, findAiSummary, saveAiFeedback } = require('../src/db/aiFeedback');

describe('AI summary feedback storage', () => {
    let db;
    let userId;
    let childId;
    let summaryId;

    beforeEach(() => {
        db = createDatabase();
        seedUser(db);
        seedChildren(db);
        userId = db.prepare("SELECT id FROM users WHERE role = 'parent'").get().id;
        childId = db.prepare('SELECT id FROM children').get().id;
        summaryId = summary();
    });
    afterEach(() => db.close());

    function summary(overrides = {}) {
        return saveAiSummary(db, {
            userId, childId, audience: 'parent', weekStart: '2026-12-14',
            text: 'The child completed a reading activity.',
            sources: [{ type: 'task', id: 1, title: 'Not stored in source references' }],
            ...overrides
        });
    }
    function feedback(overrides = {}) {
        return saveAiFeedback(db, { summaryId, userId, rating: 'helpful', ...overrides });
    }

    test('stores the exact summary and minimal source references with synthetic users', () => {
        expect(findAiSummary(db, summaryId, userId)).toMatchObject({ child_id: childId, audience: 'parent' });
        const row = db.prepare('SELECT * FROM ai_summaries').get();
        expect(row.summary_text).toBe('The child completed a reading activity.');
        expect(JSON.parse(row.sources_json)).toEqual([{ type: 'task', id: 1 }]);
        expect(row.created_at).toBeTruthy();
    });
    test('retries are idempotent and changing a rating updates one feedback row', () => {
        feedback();
        feedback();
        expect(feedback({ rating: 'incorrect' })).toEqual({ summary_id: summaryId, rating: 'incorrect' });
        expect(db.prepare('SELECT COUNT(*) AS n FROM ai_feedback').get().n).toBe(1);
    });
    test('each generated summary can receive its own feedback', () => {
        feedback();
        feedback({ summaryId: summary() });
        expect(db.prepare('SELECT COUNT(*) AS n FROM ai_feedback').get().n).toBe(2);
    });
    test('rejects another user voting on a private generated summary', () => {
        const otherId = db.prepare("SELECT id FROM users WHERE role = 'specialist'").get().id;
        expect(() => feedback({ userId: otherId })).toThrow(/FOREIGN KEY/);
        expect(findAiSummary(db, summaryId, otherId)).toBeUndefined();
    });
    test.each(['Helpful', 'other', '', null])('rejects invalid rating %s', rating => {
        expect(() => feedback({ rating })).toThrow();
    });
    test('enforces user, child and summary foreign keys', () => {
        expect(() => summary({ userId: 999999 })).toThrow(/FOREIGN KEY/);
        expect(() => summary({ childId: 999999 })).toThrow(/FOREIGN KEY/);
        expect(() => feedback({ summaryId: 999999 })).toThrow(/FOREIGN KEY/);
    });
    test.each(['2026-12-15', '2026-02-30', 'invalid'])('rejects invalid summary Monday %s', weekStart => {
        expect(() => summary({ weekStart })).toThrow(/CHECK/);
    });
    test('rejects empty summaries, child audiences and malformed sources', () => {
        expect(() => summary({ text: ' ' })).toThrow(/CHECK/);
        expect(() => summary({ audience: 'child' })).toThrow(/CHECK/);
        expect(() => db.prepare('UPDATE ai_summaries SET sources_json = ?').run('{}')).toThrow(/CHECK/);
        expect(() => db.prepare('UPDATE ai_summaries SET sources_json = ?').run('invalid')).toThrow();
    });
    test('deleting a child cascades summary and feedback removal', () => {
        feedback();
        db.prepare('DELETE FROM children WHERE id = ?').run(childId);
        expect(db.prepare('SELECT * FROM ai_summaries').all()).toEqual([]);
        expect(db.prepare('SELECT * FROM ai_feedback').all()).toEqual([]);
    });
    test('deleting a user cascades feedback removal', () => {
        const specialistId = db.prepare("SELECT id FROM users WHERE role = 'specialist'").get().id;
        const id = summary({ userId: specialistId, audience: 'specialist' });
        feedback({ summaryId: id, userId: specialistId });
        db.prepare('DELETE FROM users WHERE id = ?').run(specialistId);
        expect(db.prepare('SELECT * FROM ai_feedback').all()).toEqual([]);
    });
    test('migrations are repeatable and feedback survives reopening', () => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-feedback-'));
        const filename = path.join(directory, 'test.sqlite');
        let stored;
        try {
            stored = createDatabase(filename);
            seedUser(stored);
            seedChildren(stored);
            const data = { userId: stored.prepare("SELECT id FROM users WHERE role = 'parent'").get().id,
                childId: stored.prepare('SELECT id FROM children').get().id, audience: 'parent',
                weekStart: '2026-12-14', text: 'Synthetic summary.', sources: [] };
            const id = saveAiSummary(stored, data);
            saveAiFeedback(stored, { summaryId: id, userId: data.userId, rating: 'helpful' });
            stored.close();
            stored = createDatabase(filename);
            expect(stored.prepare('SELECT rating FROM ai_feedback').get().rating).toBe('helpful');
            expect(stored.pragma('foreign_key_check')).toEqual([]);
        } finally {
            if (stored?.open) stored.close();
            fs.rmSync(directory, { recursive: true });
        }
    });
});
