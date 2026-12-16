const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');

const jwtSecret = 'calendar-test-secret';
const path = '/api/events/upcoming';
let db;
let app;

beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-16T21:05:30Z'), doNotFake: ['nextTick', 'setImmediate'] });
    db = createDatabase();
    db.exec(`
        INSERT INTO users (id, first_name, last_name, email, password_hash, role) VALUES
          (1,'A','Test','a@example.test','unused','parent'),
          (2,'B','Test','b@example.test','unused','specialist'),
          (3,'C','Test','c@example.test','unused','child'),
          (4,'D','Test','d@example.test','unused','parent');
        INSERT INTO children (id, parent_id, first_name, last_name, date_of_birth, grade)
          VALUES (1,1,'One','Test','2017-05-10','4'), (2,4,'Two','Test','2017-05-10','4');
        INSERT INTO child_accounts (child_id, user_id) VALUES (1,3);
        INSERT INTO child_specialist_links VALUES (1,2,'Teacher');
    `);
    app = createApp(db, { jwtSecret });
});

afterEach(() => {
    jest.useRealTimers();
    db.close();
});

function get(url, id = 1) {
    const { role } = db.prepare('SELECT role FROM users WHERE id = ?').get(id);
    const token = jwt.sign({ role }, jwtSecret, { subject: String(id), expiresIn: '1h' });
    return request(app).get(url).set('Authorization', 'Bearer ' + token);
}

test('orders upcoming events from the current Istanbul minute and isolates children', async () => {
    db.exec(`
        INSERT INTO events (child_id, title, event_date, event_time, category) VALUES
          (1,'Next week','2026-12-24','09:00','School'),
          (1,'Earlier','2026-12-17','00:04','Other'),
          (1,'Later','2026-12-17','00:15','Other'),
          (1,'Now','2026-12-17','00:05','Health'),
          (1,'Same time','2026-12-17','00:05','Other'),
          (2,'Other child','2026-12-17','01:00','Other');
    `);
    const { body } = await get(path + '?childId=1').expect(200);
    expect(body.events.map(event => event.title)).toEqual(['Now','Same time','Later','Next week']);
    expect(body.events[0]).toMatchObject({ event_date: '2026-12-17', event_time: '00:05' });
    const weekly = await get('/api/events?childId=1&weekStart=2026-12-14').expect(200);
    expect(weekly.body.events.map(event => event.title)).toEqual(['Earlier','Now','Same time','Later']);
});

test('requires authentication and a valid child ID', async () => {
    await request(app).get(path + '?childId=1').expect(401);
    await get(path).expect(400);
    await get(path + '?childId=0').expect(400);
    await get(path + '?childId=1&childId=2').expect(400);
});

test.each([1, 2, 3])('limits user %i to the accessible child', async id => {
    await get(path + '?childId=1', id).expect(200, { events: [] });
    await get(path + '?childId=2', id).expect(403);
});

test('revokes access immediately after unlinking', async () => {
    db.exec('DELETE FROM child_specialist_links');
    await get(path + '?childId=1', 2).expect(403);
});

test('allows a child to view their own weekly calendar', async () => {
    db.exec(`
        INSERT INTO events (child_id, title, event_date, event_time, category)
        VALUES (1, 'Math Class', '2026-12-17', '10:00', 'School');
    `);

    const response = await get(
        '/api/events?childId=1&weekStart=2026-12-14', 3
    ).expect(200);

    expect(response.body.events).toHaveLength(1);
    expect(response.body.events[0].title).toBe('Math Class');
});

test('prevents a child from viewing another child’s calendar', async () => {
    await get(
        '/api/events?childId=2&weekStart=2026-12-14', 3
    ).expect(403);
});

test('prevents a child from creating calendar events', async () => {
    const token = jwt.sign(
        { role: 'child' },
        jwtSecret,
        { subject: '3', expiresIn: '1h' }
    );

    await request(app)
        .post('/api/events')
        .set('Authorization', 'Bearer ' + token)
        .send({
            child_id: 1,
            title: 'Unauthorized Event',
            event_date: '2026-12-18',
            event_time: '12:00',
            category: 'School'
        })
        .expect(403);

    const result = db.prepare('SELECT COUNT(*) AS count FROM events').get();
    expect(result.count).toBe(0);
});

test('revokes calendar access when the child account is unlinked', async () => {
    db.exec('DELETE FROM child_accounts WHERE user_id = 3');

    await get(
        '/api/events?childId=1&weekStart=2026-12-14', 3
    ).expect(403);

    await get('/api/events/upcoming?childId=1', 3).expect(403);
});