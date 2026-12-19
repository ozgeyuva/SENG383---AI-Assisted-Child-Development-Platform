const { createDatabase } = require('../src/db/database');
const { seedUser, seedChildren } = require('../src/db/seed');

describe('AI suggestion dismissals database', () => {
    let db;
    let parentId;
    let childId;

    beforeEach(() => {
        db = createDatabase();
        seedUser(db);
        seedChildren(db);

        parentId = db.prepare(`
            SELECT id FROM users WHERE email = ?
        `).get('parent@example.test').id;

        childId = db.prepare(`
            SELECT id FROM children WHERE parent_id = ?
        `).get(parentId).id;
    });

    afterEach(() => {
        db.close();
    });

    function dismiss(
        user = parentId,
        child = childId,
        week = '2026-12-14',
        suggestion = 'task-check-in'
    ) {
        return db.prepare(`
            INSERT INTO ai_suggestion_dismissals (
                user_id, child_id, week_start, suggestion_id
            )
            VALUES (?, ?, ?, ?)
        `).run(user, child, week, suggestion);
    }

    test('stores a dismissed AI suggestion', () => {
        dismiss();

        const row = db.prepare(`
            SELECT * FROM ai_suggestion_dismissals
        `).get();

        expect(row.user_id).toBe(parentId);
        expect(row.child_id).toBe(childId);
        expect(row.week_start).toBe('2026-12-14');
        expect(row.suggestion_id).toBe('task-check-in');
        expect(row.dismissed_at).toBeTruthy();
    });

    test('prevents duplicate dismissals', () => {
        dismiss();

        expect(() => dismiss()).toThrow(/UNIQUE/);
    });

    test('allows the same suggestion in different weeks', () => {
        dismiss();
        dismiss(parentId, childId, '2026-12-21');

        const rows = db.prepare(`
            SELECT * FROM ai_suggestion_dismissals
        `).all();

        expect(rows).toHaveLength(2);
    });

    test('allows different suggestions in the same week', () => {
        dismiss();
        dismiss(parentId, childId, '2026-12-14', 'activity-calendar');

        const rows = db.prepare(`
            SELECT * FROM ai_suggestion_dismissals
        `).all();

        expect(rows).toHaveLength(2);
    });

    test('rejects nonexistent users', () => {
        expect(() => dismiss(999999)).toThrow(/FOREIGN KEY/);
    });

    test('rejects nonexistent children', () => {
        expect(() => dismiss(parentId, 999999)).toThrow(/FOREIGN KEY/);
    });

    test('rejects a week that does not start on Monday', () => {
        expect(() =>
            dismiss(parentId, childId, '2026-12-15')
        ).toThrow(/CHECK/);
    });

    test('rejects invalid dates', () => {
        expect(() =>
            dismiss(parentId, childId, '2026-02-30')
        ).toThrow(/CHECK/);
    });

    test('rejects empty suggestion IDs', () => {
        expect(() =>
            dismiss(parentId, childId, '2026-12-14', '   ')
        ).toThrow(/CHECK/);
    });

    test('rejects suggestion IDs longer than 100 characters', () => {
        expect(() =>
            dismiss(parentId, childId, '2026-12-14', 'a'.repeat(101))
        ).toThrow(/CHECK/);
    });
});