const request = require('supertest');
const { statisticsFixture } = require('./helpers/statisticsFixture');

describe('KAN-174 weekly statistics access', () => {
  let f;
  beforeEach(() => { f = statisticsFixture(); });
  afterEach(() => f.db.close());
  const get = (query, token) => request(f.app).get('/api/statistics/weekly' + query)
    .set('Authorization', 'Bearer ' + (token ?? f.token()));
  const valid = () => '?childId=' + f.childId + '&weekStart=2026-12-14';

  test('allows the owner parent and currently linked specialist to select the same child/week', async () => {
    for (const token of [f.token(), f.token(f.specialist, 'specialist')]) {
      const response = await get(valid(), token);
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.statistics).toMatchObject({ childId: f.childId, weekStart: '2026-12-14', weekEnd: '2026-12-20' });
    }
  });
  test('does not expose whether a foreign child exists and ignores client identity overrides', async () => {
    for (const childId of [f.otherChildId, 999999]) {
      const response = await get('?childId=' + childId + '&weekStart=2026-12-14&parent_id=' + f.otherParent + '&role=parent');
      expect(response.status).toBe(403);
      expect(response.body).toEqual({ error: 'Child profile is not accessible' });
    }
    expect((await get(valid(), f.token(f.otherSpecialist, 'specialist'))).status).toBe(403);
  });
  test('rechecks revoked links and transferred ownership on every request', async () => {
    const specialistToken = f.token(f.specialist, 'specialist');
    expect((await get(valid(), specialistToken)).status).toBe(200);
    f.db.prepare('DELETE FROM child_specialist_links WHERE child_id = ?').run(f.childId);
    expect((await get(valid(), specialistToken)).status).toBe(403);
    f.db.prepare('UPDATE children SET parent_id = ? WHERE id = ?').run(f.otherParent, f.childId);
    expect((await get(valid())).status).toBe(403);
  });
  test('requires a valid token and a current parent or specialist stored role', async () => {
    expect((await request(f.app).get('/api/statistics/weekly' + valid())).status).toBe(401);
    expect((await get(valid(), 'invalid')).status).toBe(401);
    expect((await get(valid(), f.token(f.parent, 'parent', { expiresIn: -1 }))).status).toBe(401);
    expect((await get(valid(), f.token(f.childUser, 'parent'))).status).toBe(403);
    f.db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(f.specialist);
    expect((await get(valid(), f.token(f.specialist, 'specialist'))).status).toBe(403);
    expect((await get(valid(), f.token(999999))).status).toBe(401);
  });
  test.each(['', '0', '-1', '1.5', 'abc', '9007199254740992', '1&childId=2', '1%20OR%201=1'])('rejects invalid child ID: %s', async childId => {
    const response = await get('?childId=' + childId + '&weekStart=2026-12-14');
    expect(response.status).toBe(400);
    expect(response.body.field).toBe('childId');
  });
  test.each(['', '2026-12-15', '2026-02-30', '2026-2-02', '2026-12-14T00:00:00Z', '0000-01-03', '9999-12-27', '2026-12-14&weekStart=2026-12-21'])('rejects invalid Monday/week range: %s', async weekStart => {
    const response = await get('?childId=' + f.childId + '&weekStart=' + weekStart);
    expect(response.status).toBe(400);
    expect(response.body.field).toBe('weekStart');
  });
  test.each([
    ['2024-02-26', '2024-03-03'], ['2025-12-29', '2026-01-04'],
    ['2026-03-23', '2026-03-29'], ['0001-01-01', '0001-01-07'],
  ])('handles leap/year/DST boundaries as date-only ranges: %s', async (weekStart, weekEnd) => {
    const response = await get('?childId=' + f.childId + '&weekStart=' + weekStart);
    expect(response.status).toBe(200);
    expect(response.body.statistics).toMatchObject({ weekStart, weekEnd });
  });
});
