const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createDatabase } = require('../src/db/database');
const { createApp } = require('../src/app');
const { createChildLoginCodes } = require('../src/db/childLoginCodes');

describe('Single-use child login codes (FR-M1-10–13)', () => {
  let db, app, parent, otherParent, childId, clock;
  const secret = 'child-code-test-secret';
  const tokenFor = (id, role = 'parent') => jwt.sign({ role }, secret,
    { subject: String(id), expiresIn: '1h' });
  const issue = (token = tokenFor(parent), id = childId) => request(app)
    .post('/api/children/' + id + '/login-code').set('Authorization', 'Bearer ' + token);
  const login = code => request(app).post('/api/auth/child-login').send({ code });
  beforeEach(() => {
    db = createDatabase();
    clock = Date.now();
    app = createApp(db, { jwtSecret: secret, now: () => clock });
    const insert = db.prepare("INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES ('Test', 'User', ?, 'unused', ?)");
    parent = Number(insert.run('parent@test.invalid', 'parent').lastInsertRowid);
    otherParent = Number(insert.run('other@test.invalid', 'parent').lastInsertRowid);
    childId = Number(db.prepare("INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade) VALUES (?, 'Ada', 'Test', '2018-01-01', '3')")
      .run(parent).lastInsertRowid);
  });
  afterEach(() => db.close());

  test('only the owning parent can generate a code; only the digest is stored', async () => {
    expect((await request(app).post('/api/children/' + childId + '/login-code')).status).toBe(401);
    expect((await issue(tokenFor(otherParent))).status).toBe(403);
    expect((await issue(tokenFor(parent), '1x')).status).toBe(400);
    for (const role of ['specialist', 'child']) {
      const id = Number(db.prepare("INSERT INTO users (first_name,last_name,email,password_hash,role) VALUES ('Other','User',?,'unused',?)")
        .run(role + '@test.invalid', role).lastInsertRowid);
      expect((await issue(tokenFor(id, role))).status).toBe(403);
    }
    const response = await issue();
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(Date.parse(response.body.expiresAt)).toBe(clock + 600000);
    const row = db.prepare('SELECT * FROM child_login_codes').get();
    expect(row.code_hash).not.toBe(response.body.code);
    expect(row.code_hash).toHaveLength(64);
    expect(JSON.stringify(row)).not.toContain(response.body.code);
  });

  test('redeems once, creates an existing-model account and issues the correctly scoped JWT', async () => {
    const { body } = await issue();
    const response = await login(body.code.toLowerCase());
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.user).toMatchObject({ role: 'child', childId, first_name: 'Ada' });
    const payload = jwt.verify(response.body.token, secret);
    expect(payload).toMatchObject({ role: 'child', childId, sub: String(response.body.user.id) });
    expect(db.prepare('SELECT user_id FROM child_accounts WHERE child_id = ?').get(childId).user_id)
      .toBe(response.body.user.id);
    expect((await login(body.code)).status).toBe(401);
    expect((await request(app).get('/api/children').set('Authorization', 'Bearer ' + response.body.token)).status).toBe(403);
    expect((await request(app).get('/api/events?childId=' + childId + '&weekStart=2026-12-14')
      .set('Authorization', 'Bearer ' + response.body.token)).status).toBe(200);
    const nextCode = await issue();
    expect((await login(nextCode.body.code)).body.user.id).toBe(response.body.user.id);
    expect(db.prepare('SELECT COUNT(*) AS count FROM child_accounts').get().count).toBe(1);
  });

  test('replacement revokes old codes and expiry is enforced at exactly ten minutes', async () => {
    const old = await issue();
    const fresh = await issue();
    expect((await login(old.body.code)).status).toBe(401);
    clock += 600000;
    const expired = await login(fresh.body.code);
    expect(expired.status).toBe(401);
    expect(expired.body.token).toBeUndefined();
    expect(db.prepare('SELECT COUNT(*) AS count FROM child_accounts').get().count).toBe(0);
  });

  test('five consecutive failures block the client, survive app recreation and ignore spoofed forwarding headers', async () => {
    const code = (await issue()).body.code;
    for (let i = 0; i < 4; i++) expect((await login('bad')).status).toBe(401);
    expect((await login('bad')).status).toBe(429);
    app = createApp(db, { jwtSecret: secret, now: () => clock });
    const blocked = await request(app).post('/api/auth/child-login')
      .set('X-Forwarded-For', '203.0.113.123').send({ code });
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('600');
    expect(blocked.body.token).toBeUndefined();
    clock += 600000;
    const fresh = (await issue()).body.code;
    expect((await login(fresh)).status).toBe(200);
  });

  test('successful login resets consecutive failures; malformed bodies never issue a token', async () => {
    for (const code of [null, 123, {}, 'invalid']) {
      const response = await login(code);
      expect(response.status).toBe(401);
      expect(response.body.token).toBeUndefined();
    }
    expect((await login((await issue()).body.code)).status).toBe(200);
    expect((await login('bad')).status).toBe(401);
    expect(db.prepare('SELECT failures FROM child_login_attempts').get().failures).toBe(1);
  });

  test('concurrent redemption has one winner and rolls back code use if token issuance fails', async () => {
    const code = (await issue()).body.code;
    const responses = await Promise.all([login(code), login(code)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 401]);
    const next = (await issue()).body.code;
    const sign = jest.spyOn(jwt, 'sign').mockImplementation(() => { throw new Error('sign failed'); });
    try {
      expect(() => createChildLoginCodes(db, { jwtSecret: secret, now: () => clock })
        .redeem(next, 'test-client')).toThrow('sign failed');
    } finally { sign.mockRestore(); }
    expect((await login(next)).status).toBe(200);
  });
});

