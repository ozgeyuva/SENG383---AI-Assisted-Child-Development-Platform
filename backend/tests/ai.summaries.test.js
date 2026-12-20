const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { linkChildAccount } = require('../src/db/childAccounts');
const { removeChildSpecialistLink } = require('../src/db/childSpecialistLinks');
const { applyOutputRules } = require('../src/ai/safety');
const { buildPrompt } = require('../src/ai/prompts');
const {
  seedUser,
  seedChildren,
  seedChildSpecialistLinks
} = require('../src/db/seed');

describe('AI summary API', () => {
  const jwtSecret = 'ai-summary-test-secret';
  const weekStart = '2026-12-14';

  let db;
  let parent;
  let specialist;
  let otherParent;
  let otherSpecialist;
  let childUser;
  let childId;
  let otherChildId;
  let calls;
  let respond;
  let ids;

  const spyProvider = {
    name: 'spy',
    async generate(input) {
      calls.push(input);
      return respond(input);
    }
  };

  function tokenFor(user) {
    return jwt.sign({ role: user.role }, jwtSecret, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256'
    });
  }

  function summarize(user, body = { child_id: childId, week_start: weekStart }, options = {}) {
    const app = createApp(db, { jwtSecret, aiProvider: spyProvider, ...options });
    const call = request(app).post('/api/ai/summaries').send(body);
    return user ? call.set('Authorization', `Bearer ${tokenFor(user)}`) : call;
  }

  function createUser(email, role) {
    const id = Number(db.prepare(`
      INSERT INTO users (first_name, last_name, email, password_hash, role)
      VALUES ('Test', ?, ?, 'test-only-placeholder', ?)
    `).run(role, email, role).lastInsertRowid);

    return { id, role };
  }

  function insert(sql, ...values) {
    return Number(db.prepare(sql).run(...values).lastInsertRowid);
  }

  function addTask(selectedChildId, title, dueDate, status) {
    return insert(`
      INSERT INTO tasks (child_id, assigned_by, title, description, category, due_date, status)
      VALUES (?, ?, ?, 'Practice at home.', 'Academic', ?, ?)
    `, selectedChildId, specialist.id, title, dueDate, status);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);
    seedChildSpecialistLinks(db);
    calls = [];
    respond = () => 'The child completed most planned activities this week.';

    const findUser = db.prepare('SELECT id, role FROM users WHERE email = ?');
    parent = findUser.get('parent@example.test');
    specialist = findUser.get('specialist@example.test');
    childId = db.prepare('SELECT child_id FROM child_specialist_links').get().child_id;

    otherParent = createUser('other-parent@example.test', 'parent');
    otherSpecialist = createUser('other-specialist@example.test', 'specialist');
    childUser = createUser('child-account@example.test', 'child');
    linkChildAccount(db, childId, childUser.id);

    otherChildId = insert(`
      INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
      VALUES (?, 'Other', 'Child', '2018-05-05', '2')
    `, otherParent.id);

    ids = {
      completedTask: addTask(childId, 'Reading log', '2026-12-15', 'Completed'),
      openTask: addTask(childId, 'Spelling list', '2026-12-20', 'Not Started'),
      event: insert(`
        INSERT INTO events (child_id, title, event_date, event_time, category)
        VALUES (?, 'Swimming', '2026-12-16', '15:00', 'Extracurricular')
      `, childId),
      observation: insert(`
        INSERT INTO observations (
          child_id, author_id, author_type, observation_date,
          title, development_area, observation_text
        )
        VALUES (?, ?, 'Teacher', '2026-12-17', 'Focus in class', 'Academic', 'Stayed on task for twenty minutes.')
      `, childId, specialist.id),
      document: insert(`
        INSERT INTO documents (child_id, uploaded_by, original_name, mime_type, category, storage_key, uploaded_at)
        VALUES (?, ?, 'term-report.pdf', 'application/pdf', 'Reports', 'ai-test-report', '2026-12-18 09:00:00')
      `, childId, parent.id)
    };

    addTask(childId, 'Next week task', '2026-12-21', 'Not Started');
    addTask(childId, 'Last week task', '2026-12-13', 'Completed');
    addTask(otherChildId, 'Other child task', '2026-12-16', 'Completed');
    insert(`
      INSERT INTO events (child_id, title, event_date, event_time, category)
      VALUES (?, 'Other child event', '2026-12-16', '10:00', 'School')
    `, otherChildId);
  });

  afterEach(() => {
    db?.close();
  });

  test('returns a labelled parent summary with the week range and its source records', async () => {
    const response = await summarize(parent);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      child_id: childId,
      week_start: '2026-12-14',
      week_end: '2026-12-20'
    });
    expect(response.body.summary).toMatchObject({
      ai_generated: true,
      audience: 'parent',
      provider: 'spy',
      text: 'The child completed most planned activities this week.'
    });
    expect(response.body.summary.disclaimer).toMatch(/not a diagnosis/i);
    expect(response.body.summary.sources).toEqual([
      { type: 'task', id: ids.completedTask, date: '2026-12-15', title: 'Reading log' },
      { type: 'event', id: ids.event, date: '2026-12-16', title: 'Swimming' },
      { type: 'observation', id: ids.observation, date: '2026-12-17', title: 'Focus in class' },
      { type: 'document', id: ids.document, date: '2026-12-18', title: 'term-report.pdf' },
      { type: 'task', id: ids.openTask, date: '2026-12-20', title: 'Spelling list' }
    ]);
  });

  test('uses separate prompt templates for parents and specialists', async () => {
    await summarize(parent);
    await summarize(specialist);

    expect(calls.map(call => call.role)).toEqual(['parent', 'specialist']);
    expect(calls[0].prompt).toMatch(/for a parent/);
    expect(calls[1].prompt).toMatch(/for a specialist working with the child/);
    expect(calls[0].prompt).not.toBe(calls[1].prompt);

    for (const { prompt } of calls) {
      expect(prompt).toMatch(/Do not give a diagnosis/);
      expect(prompt).toMatch(/reviewed by a person/);
    }
  });

  test('sends only this child’s accessible records for the week and no personal names', async () => {
    await summarize(parent);

    const [{ prompt, records }] = calls;
    const childName = db.prepare('SELECT first_name, last_name FROM children WHERE id = ?').get(childId);

    expect(records.map(record => `${record.type}:${record.id}`).sort()).toEqual([
      `document:${ids.document}`,
      `event:${ids.event}`,
      `observation:${ids.observation}`,
      `task:${ids.completedTask}`,
      `task:${ids.openTask}`
    ].sort());
    expect(prompt).not.toMatch(/Other child|Next week task|Last week task/);
    expect(prompt).not.toContain(childName.first_name);
    expect(prompt).not.toContain(childName.last_name);
    expect(prompt).not.toMatch(/Demo|example\.test/);
  });

  function addPrivateTasks(dueDate = '2026-12-16') {
    db.prepare(`
      INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
      VALUES (?, ?, 'Teacher') ON CONFLICT DO NOTHING
    `).run(childId, otherSpecialist.id);
    const query = db.prepare(`
      INSERT INTO tasks (child_id, assigned_by, title, description, category, due_date)
      VALUES (?, ?, ?, ?, 'Academic', ?)
    `);
    return [parent, otherSpecialist].map((assigner, index) => Number(query.run(
      childId, assigner.id, `Private assignment ${index}`,
      `Private assignment details ${index}`, dueDate
    ).lastInsertRowid));
  }

  test('specialist AI input and source links match the tasks accessible through the task API', async () => {
    const privateIds = addPrivateTasks();
    const app = createApp(db, { jwtSecret });
    const listed = await request(app).get(`/api/tasks?childId=${childId}`)
      .set('Authorization', `Bearer ${tokenFor(specialist)}`);
    expect(listed.status).toBe(200);
    const expectedIds = listed.body.tasks
      .filter(task => task.due_date >= weekStart && task.due_date <= '2026-12-20')
      .map(task => task.id).sort((a, b) => a - b);

    const response = await summarize(specialist);

    expect(response.status).toBe(200);
    expect(calls[0].records.filter(record => record.type === 'task').map(record => record.id)
      .sort((a, b) => a - b)).toEqual(expectedIds);
    expect(response.body.summary.sources.filter(source => source.type === 'task').map(source => source.id)
      .sort((a, b) => a - b)).toEqual(expectedIds);
    expect(JSON.stringify(calls[0])).not.toMatch(/Private assignment/);
    for (const id of privateIds) expect(expectedIds).not.toContain(id);
  });

  test('the owning parent summary retains tasks from every assigner', async () => {
    const privateIds = addPrivateTasks();

    const response = await summarize(parent);

    expect(response.status).toBe(200);
    const taskIds = response.body.summary.sources.filter(source => source.type === 'task').map(source => source.id);
    expect(taskIds).toEqual(expect.arrayContaining([ids.completedTask, ids.openTask, ...privateIds]));
    expect(calls[0].records.filter(record => record.type === 'task')).toHaveLength(4);
  });

  test('a week containing only other assigners tasks returns no records without invoking the specialist provider', async () => {
    addPrivateTasks('2027-01-04');

    const response = await summarize(specialist, { child_id: childId, week_start: '2027-01-04' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'no_records', summary: null });
    expect(calls).toHaveLength(0);
  });

  test('rejects a specialist summary if an accessible task is reassigned while generating', async () => {
    respond = () => {
      db.prepare('UPDATE tasks SET assigned_by = ? WHERE id = ?').run(parent.id, ids.completedTask);
      return 'Weekly activities are ready for review.';
    };

    const response = await summarize(specialist);

    expect(response.status).toBe(409);
    expect(response.body).not.toHaveProperty('summary');
  });

  test('changes to hidden assignments do not invalidate the specialist summary', async () => {
    const [privateId] = addPrivateTasks();
    respond = () => {
      db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run('Changed private assignment', privateId);
      return 'Weekly activities are ready for review.';
    };

    const response = await summarize(specialist);

    expect(response.status).toBe(200);
    expect(JSON.stringify(calls[0])).not.toMatch(/Private assignment|Changed private/);
  });

  test.each(['parent', 'specialist'])('rejects a summary if the current %s role changes during generation', async role => {
    const user = role === 'parent' ? parent : specialist;
    respond = () => {
      db.prepare("UPDATE users SET role = 'child' WHERE id = ?").run(user.id);
      return 'Weekly activities are ready for review.';
    };

    const response = await summarize(user);

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('summary');
  });

  test('stops including records as soon as the specialist is unlinked', async () => {
    removeChildSpecialistLink(db, childId, specialist.id);

    const response = await summarize(specialist);

    expect(response.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  test('returns a no-records status without calling the provider', async () => {
    const response = await summarize(parent, { child_id: childId, week_start: '2026-11-02' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'no_records',
      summary: null,
      week_start: '2026-11-02',
      week_end: '2026-11-08'
    });
    expect(response.body.message).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  test('hides provider errors behind a retryable failure message', async () => {
    respond = () => {
      throw new Error('quota exceeded for key sk-secret-123 while reading Focus in class');
    };

    const response = await summarize(parent);

    expect(response.status).toBe(502);
    expect(response.body.status).toBe('failed');
    expect(response.body.error).toBe('The AI summary could not be generated. Please try again.');
    expect(JSON.stringify(response.body)).not.toMatch(/quota|sk-secret|Focus in class/);
  });

  test('fails safely when the provider does not answer in time', async () => {
    respond = () => new Promise(() => {});

    const response = await summarize(parent, undefined, { aiTimeoutMs: 20 });

    expect(response.status).toBe(502);
    expect(response.body.status).toBe('failed');
  });

  test('removes diagnosis, medication and decision sentences from the output', async () => {
    respond = () => 'The child read every day. The child has ADHD. Start medication next week. We have decided to change the school plan. Keep practicing at home.';

    const response = await summarize(parent);

    expect(response.status).toBe(200);
    expect(response.body.summary.text).toBe('The child read every day. Keep practicing at home.');
    expect(response.body.summary.removed_sentences).toBe(3);
  });

  test('fails instead of returning an empty summary when every sentence is blocked', async () => {
    respond = () => 'This looks like a diagnosis of dyslexia.';

    const response = await summarize(parent);

    expect(response.status).toBe(502);
  });

  test('works with the default mock provider without any API key', async () => {
    const app = createApp(db, { jwtSecret });
    const response = await request(app)
      .post('/api/ai/summaries')
      .set('Authorization', `Bearer ${tokenFor(specialist)}`)
      .send({ child_id: childId, week_start: weekStart });

    expect(response.status).toBe(200);
    expect(response.body.summary.provider).toBe('mock');
    expect(response.body.summary.text).toMatch(/Task completion: 1 of 2 tasks completed/);
  });

  test.each([
    ['a child account', () => childUser, 403],
    ['another parent', () => otherParent, 403],
    ['an unlinked specialist', () => otherSpecialist, 403],
    ['an anonymous user', () => null, 401]
  ])('rejects %s without calling the provider', async (_name, user, status) => {
    const response = await summarize(user());

    expect(response.status).toBe(status);
    expect(calls).toHaveLength(0);
  });

  test.each([
    [{ week_start: weekStart }, 'child_id'],
    [{ child_id: 'abc', week_start: weekStart }, 'child_id'],
    [{ child_id: 1, week_start: '2026-12-15' }, 'week_start'],
    [{ child_id: 1, week_start: '2026-02-30' }, 'week_start'],
    [{ child_id: 1 }, 'week_start']
  ])('rejects invalid input %p', async (body, field) => {
    const response = await summarize(parent, body);

    expect(response.status).toBe(400);
    expect(response.body.field).toBe(field);
    expect(calls).toHaveLength(0);
  });

    function gemini(payload) {
    return {
      aiProvider: null,
      aiProviderName: 'gemini',
      geminiApiKey: 'fake-key',
      geminiModel: 'gemini-test',
      geminiRequest: jest.fn(async () => ({
        ok: true,
        json: async () => ({
          candidates: [{
            finishReason: 'STOP',
            content: {
              parts: [{ text: JSON.stringify(payload) }]
            }
          }]
        })
      }))
    };
  }

  test('generates a weekly summary using Gemini', async () => {
    const options = gemini({
      facts: ['tasks'],
      suggestions: []
    });

    const response = await summarize(parent, undefined, options);

    expect(response.status).toBe(200);
    expect(response.body.summary.provider).toBe('gemini');
    expect(response.body.summary.text).toBe(
      'The child completed 1 of 2 tasks this week.'
    );
    expect(options.geminiRequest).toHaveBeenCalledTimes(1);
  });

  test('does not send personal record details to Gemini', async () => {
    const options = gemini({
      facts: ['tasks'],
      suggestions: []
    });

    await summarize(parent, undefined, options);

    const [url, init] = options.geminiRequest.mock.calls[0];

    expect(url).toContain('generativelanguage.googleapis.com');
    expect(init.headers['x-goog-api-key']).toBe('fake-key');
    expect(init.body).not.toMatch(
      /Reading log|Swimming|Focus in class|term-report|Stayed on task|child_id/
    );
  });

  test('rejects invented facts from Gemini', async () => {
    const options = gemini({
      facts: ['invented'],
      suggestions: []
    });

    const response = await summarize(parent, undefined, options);

    expect(response.status).toBe(502);
    expect(response.text).not.toContain('invented');
  });

  test('handles missing Gemini credentials safely', async () => {
    const options = gemini({ facts: ['tasks'] });

    options.geminiApiKey = '';

    const response = await summarize(parent, undefined, options);

    expect(response.status).toBe(502);
    expect(options.geminiRequest).not.toHaveBeenCalled();
  });
    test('returns suggestion cards for parents', async () => {
    const response = await summarize(parent);

    expect(response.status).toBe(200);
    expect(response.body.summary.suggestions).toHaveLength(5);

    for (const card of response.body.summary.suggestions) {
      expect(card).toEqual({
        id: expect.any(String),
        category: expect.any(String),
        title: expect.any(String),
        explanation: expect.any(String)
      });
    }
  });

  test('does not return suggestion cards for specialists', async () => {
    const response = await summarize(specialist);

    expect(response.status).toBe(200);
    expect(response.body.summary).not.toHaveProperty('suggestions');
  });

  test('returns only suggestions relevant to the selected week', async () => {
    const response = await summarize(parent, {
      child_id: childId,
      week_start: '2026-12-21'
    });

    expect(response.status).toBe(200);
    expect(response.body.summary.suggestions).toHaveLength(1);
    expect(response.body.summary.suggestions[0].id).toBe('task-check-in');
  });

  test('filters invented Gemini suggestion IDs', async () => {
    const options = gemini({
      facts: ['tasks'],
      suggestions: ['task-check-in', 'invalid-suggestion']
    });

    const response = await summarize(parent, undefined, options);

    expect(response.status).toBe(200);
    expect(response.body.summary.suggestions).toHaveLength(1);
    expect(response.body.summary.suggestions[0].id).toBe('task-check-in');
  });

  test('limits Gemini suggestions to three cards', async () => {
    const options = gemini({
      facts: ['tasks'],
      suggestions: [
        'task-check-in',
        'reflect-on-progress',
        'activity-calendar',
        'observation-follow-up',
        'document-review'
      ]
    });

    const response = await summarize(parent, undefined, options);

    expect(response.status).toBe(200);
    expect(response.body.summary.suggestions).toHaveLength(3);
  });
    function dismiss(user, changes = {}) {
    const call = request(createApp(db, { jwtSecret }))
      .post('/api/ai/suggestions/dismiss')
      .send({
        child_id: childId,
        week_start: weekStart,
        suggestion_id: 'task-check-in',
        ...changes
      });

    return user
      ? call.set('Authorization', `Bearer ${tokenFor(user)}`)
      : call;
  }

  test('allows a parent to dismiss a suggestion', async () => {
    const response = await dismiss(parent);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('dismissed');
    expect(response.body.suggestion_id).toBe('task-check-in');
  });

  test('rejects unauthenticated dismissal requests', async () => {
    await dismiss(null).expect(401);
  });

  test('rejects specialist and child dismissal requests', async () => {
    await dismiss(specialist).expect(403);
    await dismiss(childUser).expect(403);
  });

  test('prevents another parent from dismissing suggestions', async () => {
    await dismiss(otherParent).expect(403);
  });

  test('rejects unknown suggestion IDs', async () => {
    await dismiss(parent, {
      suggestion_id: 'unknown'
    }).expect(400);
  });

  test('rejects invalid week start dates', async () => {
    await dismiss(parent, {
      week_start: '2026-12-15'
    }).expect(400);
  });

  test('does not create duplicate dismissals', async () => {
    await dismiss(parent).expect(200);
    await dismiss(parent).expect(200);

    const rows = db.prepare(`
      SELECT * FROM ai_suggestion_dismissals
    `).all();

    expect(rows).toHaveLength(1);
  });

  test('hides dismissed suggestions from future summaries', async () => {
    await dismiss(parent).expect(200);

    const response = await summarize(parent);
    const ids = response.body.summary.suggestions.map(card => card.id);

    expect(ids).not.toContain('task-check-in');
    expect(ids).toContain('activity-calendar');
  });

  test('keeps suggestions available in other weeks', async () => {
    await dismiss(parent).expect(200);

    const response = await summarize(parent, {
      child_id: childId,
      week_start: '2026-12-21'
    });

    const ids = response.body.summary.suggestions.map(card => card.id);

    expect(ids).toContain('task-check-in');
  });

  test('dismissing a suggestion does not create tasks', async () => {
    const before = db.prepare('SELECT COUNT(*) AS count FROM tasks').get();

    await dismiss(parent).expect(200);

    const after = db.prepare('SELECT COUNT(*) AS count FROM tasks').get();

    expect(after.count).toBe(before.count);
  });
});

describe('AI safety helpers', () => {
  test('keeps neutral sentences and counts removed ones', () => {
    expect(applyOutputRules('Good week. A therapy plan is needed. Played outside.')).toEqual({
      text: 'Good week. Played outside.',
      removed: 1
    });
  });

  test('rejects unknown prompt roles', () => {
    expect(() => buildPrompt('child', { weekStart: '2026-12-14', weekEnd: '2026-12-20', records: [] }))
      .toThrow(/Unsupported summary role/);
  });
});
