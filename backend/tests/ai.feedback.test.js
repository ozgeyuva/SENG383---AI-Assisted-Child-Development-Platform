const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');

describe('AI summary feedback API', () => {
    const jwtSecret = 'synthetic-feedback-test-secret';
    let db;
    let app;
    let parent;
    let specialist;
    let childUser;
    let outsider;
    let childId;
    let taskId;

    function user(role, label = role) {
        return { role, id: Number(db.prepare(`
            INSERT INTO users (first_name, last_name, email, password_hash, role)
            VALUES ('Synthetic', 'Account', ?, 'test-only-placeholder', ?)
        `).run(`${label}@example.test`, role).lastInsertRowid) };
    }
    function token(account, options = {}) {
        return jwt.sign({ role: account.role }, jwtSecret,
            { subject: String(account.id), expiresIn: '1h', ...options });
    }
    function generate(account = parent, body = { child_id: childId, week_start: '2026-12-14' }, selectedApp = app) {
        return request(selectedApp).post('/api/ai/summaries')
            .set('Authorization', `Bearer ${token(account)}`).send(body);
    }
    function rate(summaryId, account = parent, body = { rating: 'helpful' }) {
        const call = request(app).post(`/api/ai/summaries/${summaryId}/feedback`).send(body);
        return account ? call.set('Authorization', `Bearer ${token(account)}`) : call;
    }
    function rows(table = 'ai_feedback') {
        return db.prepare(`SELECT * FROM ${table}`).all();
    }

    beforeEach(() => {
        db = createDatabase();
        parent = user('parent');
        specialist = user('specialist');
        outsider = user('parent', 'outsider');
        childUser = user('child');
        childId = Number(db.prepare(`
            INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
            VALUES (?, 'Synthetic', 'Child', '2017-05-10', '4')
        `).run(parent.id).lastInsertRowid);
        db.prepare(`INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
                    VALUES (?, ?, 'Teacher')`).run(childId, specialist.id);
        taskId = Number(db.prepare(`
            INSERT INTO tasks (child_id, assigned_by, title, description, category, due_date)
            VALUES (?, ?, 'Synthetic task', 'Practice reading.', 'Academic', '2026-12-15')
        `).run(childId, specialist.id).lastInsertRowid);
        app = createApp(db, { jwtSecret, aiProviderName: 'mock' });
    });
    afterEach(() => db.close());

    test.each(['parent', 'specialist'])('%s can submit authenticated feedback for their own summary', async role => {
        const account = role === 'parent' ? parent : specialist;
        const generated = await generate(account);
        expect(generated.status).toBe(200);
        expect(generated.body.summary.id).toEqual(expect.any(Number));
        const id = generated.body.summary.id;
        const saved = rows('ai_summaries')[0];
        expect(saved.summary_text).toBe(generated.body.summary.text);
        expect(saved.user_id).toBe(account.id);
        const response = await rate(id, account);
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ feedback: { summary_id: id, rating: 'helpful' } });
        expect(response.headers['cache-control']).toBe('no-store');
        expect(rows()[0]).toMatchObject({ user_id: account.id, summary_id: id, rating: 'helpful' });
    });
    test('repeat submissions are idempotent and a changed choice updates the same row', async () => {
        const id = (await generate()).body.summary.id;
        await rate(id);
        await rate(id);
        const response = await rate(id, parent, { rating: 'incorrect' });
        expect(response.status).toBe(200);
        expect(rows()).toHaveLength(1);
        expect(rows()[0].rating).toBe('incorrect');
    });
    test('regeneration creates a new identity without inheriting previous feedback', async () => {
        const first = (await generate()).body.summary.id;
        await rate(first);
        const second = (await generate()).body.summary.id;
        expect(second).not.toBe(first);
        expect(rows()).toHaveLength(1);
        expect(rows()[0].summary_id).toBe(first);
    });
    test.each(['Helpful', 'bad', '', null, 1, {}, ['helpful']])('rejects invalid rating %j', async rating => {
        const id = (await generate()).body.summary.id;
        expect((await rate(id, parent, { rating })).status).toBe(400);
        expect(rows()).toEqual([]);
    });
    test('rejects a missing rating', async () => {
        const id = (await generate()).body.summary.id;
        expect((await rate(id, parent, {})).status).toBe(400);
    });
    test.each(['0', '-1', '1.5', 'abc', '01', '9007199254740992'])('rejects invalid summary ID %s', async id => {
        expect((await rate(id)).status).toBe(400);
    });
    test('requires a valid nonexpired JWT', async () => {
        const id = (await generate()).body.summary.id;
        expect((await rate(id, null)).status).toBe(401);
        for (const auth of ['invalid', token(parent, { expiresIn: -1 })]) {
            const response = await request(app).post(`/api/ai/summaries/${id}/feedback`)
                .set('Authorization', `Bearer ${auth}`).send({ rating: 'helpful' });
            expect(response.status).toBe(401);
        }
        expect(rows()).toEqual([]);
    });
    test('rejects child accounts', async () => {
        const id = (await generate()).body.summary.id;
        expect((await rate(id, childUser)).status).toBe(403);
    });
    test('does not disclose private summaries or allow another linked role to vote on them', async () => {
        const id = (await generate()).body.summary.id;
        const missing = await rate(999999);
        for (const account of [outsider, specialist]) {
            const denied = await rate(id, account);
            expect(denied.status).toBe(403);
            expect(denied.body).toEqual(missing.body);
        }
        expect(missing.status).toBe(403);
        expect(rows()).toEqual([]);
    });
    test('ignores client-supplied identity, role and child overrides', async () => {
        const id = (await generate()).body.summary.id;
        expect((await rate(id, outsider, { rating: 'helpful', user_id: parent.id, child_id: childId, role: 'parent' })).status).toBe(403);
        expect((await rate(id, parent, { rating: 'incorrect', user_id: outsider.id })).status).toBe(200);
        expect(rows()[0].user_id).toBe(parent.id);
    });
    test('rechecks parent ownership on submission', async () => {
        const id = (await generate()).body.summary.id;
        db.prepare('UPDATE children SET parent_id = ? WHERE id = ?').run(outsider.id, childId);
        expect((await rate(id)).status).toBe(403);
        expect(rows()).toEqual([]);
    });
    test('rechecks specialist links on submission', async () => {
        const id = (await generate(specialist)).body.summary.id;
        db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(specialist.id);
        expect((await rate(id, specialist)).status).toBe(403);
        expect(rows()).toEqual([]);
    });
    test('denies a prior audience after the stored role changes', async () => {
        const id = (await generate(specialist)).body.summary.id;
        db.prepare("UPDATE users SET role = 'parent' WHERE id = ?").run(specialist.id);
        expect((await rate(id, specialist)).status).toBe(403);
        expect(rows()).toEqual([]);
    });
    test('deleted accounts cannot submit with a still-valid token', async () => {
        const id = (await generate(specialist)).body.summary.id;
        db.prepare('DELETE FROM tasks WHERE assigned_by = ?').run(specialist.id);
        db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(specialist.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(specialist.id);
        expect((await rate(id, specialist)).status).toBe(401);
    });
    test('revoking document permission makes its previous summary inaccessible', async () => {
        const documentId = Number(db.prepare(`
            INSERT INTO documents (child_id, uploaded_by, original_name, mime_type, category, storage_key, uploaded_at)
            VALUES (?, ?, 'synthetic.pdf', 'application/pdf', 'Reports', 'feedback-test', '2026-12-16 10:00:00')
        `).run(childId, parent.id).lastInsertRowid);
        const id = (await generate(specialist)).body.summary.id;
        db.prepare('INSERT INTO document_sharing_settings (document_id) VALUES (?)').run(documentId);
        expect((await rate(id, specialist)).status).toBe(403);
        expect(rows()).toEqual([]);
    });
    test('changing assignment ownership invalidates specialist access to its prior summary', async () => {
        const id = (await generate(specialist)).body.summary.id;
        db.prepare('UPDATE tasks SET assigned_by = ? WHERE id = ?').run(parent.id, taskId);
        expect((await rate(id, specialist)).status).toBe(403);
    });
    test('deleted source records cannot receive feedback through a stale summary', async () => {
        const id = (await generate()).body.summary.id;
        db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
        expect((await rate(id)).status).toBe(403);
    });
    test('empty weeks and failed generation do not store feedback targets', async () => {
        const empty = await generate(parent, { child_id: childId, week_start: '2026-12-21' });
        expect(empty.body.status).toBe('no_records');
        const failedApp = createApp(db, { jwtSecret, aiProvider: {
            name: 'failed', generate: async () => { throw new Error('Synthetic failure'); }
        } });
        expect((await generate(parent, undefined, failedApp)).status).toBe(502);
        expect(rows('ai_summaries')).toEqual([]);
    });
    test('access revoked while the provider runs never creates a summary target', async () => {
        const changedApp = createApp(db, { jwtSecret, aiProvider: {
            name: 'changed', generate: async () => {
                db.prepare('DELETE FROM child_specialist_links WHERE specialist_id = ?').run(specialist.id);
                return 'The child completed an activity.';
            }
        } });
        expect((await generate(specialist, undefined, changedApp)).status).toBe(403);
        expect(rows('ai_summaries')).toEqual([]);
    });
});
