const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');

describe('Reviewed AI suggestions use the M4 task API (KAN-211)', () => {
    const jwtSecret = 'synthetic-reviewed-ai-task-secret';
    let db;
    let app;
    let parent;
    let outsider;
    let specialist;
    let childAccount;
    let childId;

    function user(role, label = role) {
        return { role, id: Number(db.prepare(`
            INSERT INTO users (first_name, last_name, email, password_hash, role)
            VALUES ('Synthetic', 'Account', ?, 'test-only-placeholder', ?)
        `).run(`${label}@example.test`, role).lastInsertRowid) };
    }
    function token(account, expiresIn = '1h') {
        return jwt.sign({ role: account.role }, jwtSecret, { subject: String(account.id), expiresIn });
    }
    function tasks() {
        return db.prepare('SELECT * FROM tasks ORDER BY id').all();
    }
    function assign(body, account = parent) {
        const call = request(app).post('/api/tasks').send(body);
        return account ? call.set('Authorization', `Bearer ${token(account)}`) : call;
    }
    async function suggestion() {
        const result = await request(app).post('/api/ai/summaries')
            .set('Authorization', `Bearer ${token(parent)}`)
            .send({ child_id: childId, week_start: '2026-12-14' });
        expect(result.status).toBe(200);
        expect(result.body.summary.suggestions).toHaveLength(1);
        return result.body.summary.suggestions[0];
    }
    function reviewed(card, overrides = {}) {
        return { child_id: childId, title: ` Reviewed: ${card.title} `,
            description: ` ${card.explanation} Discuss together on Tuesday. `,
            category: 'Academic', due_date: '2026-12-22', ...overrides };
    }

    beforeEach(() => {
        db = createDatabase();
        parent = user('parent');
        outsider = user('parent', 'outsider');
        specialist = user('specialist');
        childAccount = user('child');
        childId = Number(db.prepare(`
            INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
            VALUES (?, 'Synthetic', 'Child', '2017-05-10', '4')
        `).run(parent.id).lastInsertRowid);
        db.prepare('INSERT INTO child_accounts (child_id, user_id) VALUES (?, ?)').run(childId, childAccount.id);
        db.prepare(`INSERT INTO events (child_id, title, event_date, event_time, category)
                    VALUES (?, 'Synthetic calendar activity', '2026-12-15', '14:30', 'School')`).run(childId);
        app = createApp(db, { jwtSecret, aiProviderName: 'mock' });
    });
    afterEach(() => db.close());

    test('generating suggestions and loading form categories do not create tasks', async () => {
        const card = await suggestion();
        const categories = await request(app).get('/api/tasks/categories')
            .set('Authorization', `Bearer ${token(parent)}`);
        expect(categories.status).toBe(200);
        expect(categories.body.categories).toContain(card.category);
        expect(tasks()).toEqual([]);
    });
    test('the shared task API creates only the reviewed fields with server-owned identity and initial state', async () => {
        const card = await suggestion();
        const body = reviewed(card, { assigned_by: outsider.id, parent_id: outsider.id,
            id: 999999, status: 'Completed', completed_at: '2026-12-14',
            created_at: '2000-01-01', suggestion_id: card.id,
            task: { child_id: 999999, status: 'Completed' } });
        const result = await assign(body);
        expect(result.status).toBe(201);
        expect(result.body.task).toMatchObject({ child_id: childId, assigned_by: parent.id,
            title: body.title.trim(), description: body.description.trim(), category: 'Academic',
            due_date: '2026-12-22', status: 'Not Started', completed_at: null });
        expect(result.body.task.id).not.toBe(999999);
        expect(result.body.task.created_at).not.toBe('2000-01-01');
        expect(tasks()).toEqual([result.body.task]);
        const mine = await request(app).get('/api/tasks/mine')
            .set('Authorization', `Bearer ${token(childAccount)}`);
        expect(mine.status).toBe(200);
        expect(mine.body.tasks).toEqual([result.body.task]);
        const parentList = await request(app).get(`/api/tasks?childId=${childId}`)
            .set('Authorization', `Bearer ${token(parent)}`);
        expect(parentList.body.tasks).toEqual([result.body.task]);
    });
    test('raw suggestion data and client confirmation flags cannot replace required reviewed details', async () => {
        const card = await suggestion();
        const result = await assign({ ...card, child_id: childId, confirmed: true, reviewed: true });
        expect(result.status).toBe(400);
        expect(result.body.errors).toMatchObject({ description: expect.any(String), due_date: expect.any(String) });
        expect(tasks()).toEqual([]);
    });
    test.each(['title', 'description', 'category', 'due_date'])('requires reviewed %s before saving', async field => {
        const card = await suggestion();
        const result = await assign(reviewed(card, { [field]: ' ' }));
        expect(result.status).toBe(400);
        expect(result.body.field).toBe(field);
        expect(tasks()).toEqual([]);
    });
    test.each([
        ['title', 'x'.repeat(121)], ['category', 'AI Study Habits'],
        ['due_date', '2026-02-30'], ['due_date', '2026-12-22T00:00:00Z']
    ])('validates edited %s on the server', async (field, value) => {
        const card = await suggestion();
        const result = await assign(reviewed(card, { [field]: value }));
        expect(result.status).toBe(400);
        expect(result.body.field).toBe(field);
        expect(tasks()).toEqual([]);
    });
    test.each([120, 121])('applies the title limit after trimming (%s characters)', async length => {
        const card = await suggestion();
        const result = await assign(reviewed(card, { title: ` ${'x'.repeat(length)} ` }));
        expect(result.status).toBe(length === 120 ? 201 : 400);
        expect(tasks()).toHaveLength(length === 120 ? 1 : 0);
    });
    test('permits correction after validation failure without saving the rejected draft', async () => {
        const card = await suggestion();
        const invalid = await assign(reviewed(card, { title: 'x'.repeat(121) }));
        expect(invalid.status).toBe(400);
        expect(invalid.body.errors.title).toBe('Title must be at most 120 characters.');
        expect(tasks()).toEqual([]);
        expect((await assign(reviewed(card, { title: 'Parent corrected the title' }))).status).toBe(201);
        expect(tasks()).toHaveLength(1);
    });
    test.each(['anonymous', 'child', 'other parent', 'unlinked specialist'])('denies confirmation by %s', async kind => {
        const card = await suggestion();
        const account = { anonymous: null, child: childAccount, 'other parent': outsider,
            'unlinked specialist': specialist }[kind];
        const result = await assign(reviewed(card), account);
        expect(result.status).toBe(kind === 'anonymous' ? 401 : 403);
        expect(tasks()).toEqual([]);
    });
    test('rejects an expired session after the draft was opened', async () => {
        const card = await suggestion();
        const result = await request(app).post('/api/tasks')
            .set('Authorization', `Bearer ${token(parent, -1)}`).send(reviewed(card));
        expect(result.status).toBe(401);
        expect(tasks()).toEqual([]);
    });
    test('rechecks current stored role after generating a suggestion', async () => {
        const card = await suggestion();
        db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(parent.id);
        expect((await assign(reviewed(card))).status).toBe(403);
        expect(tasks()).toEqual([]);
    });
    test('rechecks current child ownership at confirmation', async () => {
        const card = await suggestion();
        db.prepare('UPDATE children SET parent_id = ? WHERE id = ?').run(outsider.id, childId);
        expect((await assign(reviewed(card))).status).toBe(403);
        expect(tasks()).toEqual([]);
    });
    test('suggestion metadata cannot grant access to another child', async () => {
        const card = await suggestion();
        const otherChildId = Number(db.prepare(`
            INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
            VALUES (?, 'Other', 'Child', '2018-05-10', '3')
        `).run(outsider.id).lastInsertRowid);
        const result = await assign(reviewed(card, { child_id: otherChildId, parent_id: parent.id,
            confirmed: true, suggestion_id: card.id }));
        expect(result.status).toBe(403);
        expect(tasks()).toEqual([]);
    });
});
