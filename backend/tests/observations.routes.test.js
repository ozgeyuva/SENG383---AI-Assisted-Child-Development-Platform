const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createDatabase } = require('../src/db/database');
const { linkChildAccount } = require('../src/db/childAccounts');
const { removeChildSpecialistLink } = require('../src/db/childSpecialistLinks');
const {
  seedUser,
  seedChildren,
  seedChildSpecialistLinks
} = require('../src/db/seed');

describe('Observation API', () => {
  const jwtSecret = 'observation-test-secret';

  let db;
  let app;
  let parent;
  let specialist;
  let otherSpecialist;
  let otherParent;
  let childUser;
  let childId;
  let otherChildId;

  const validBody = () => ({
    child_id: childId,
    observation_date: '2026-12-14',
    title: 'Reading practice',
    development_area: 'Academic',
    observation_text: 'Read two short stories aloud with support.'
  });

  function tokenFor(user) {
    return jwt.sign({ role: user.role }, jwtSecret, {
      subject: String(user.id),
      expiresIn: '1h',
      algorithm: 'HS256'
    });
  }

  function as(user, method, url) {
    const call = request(app)[method](url);
    return user ? call.set('Authorization', `Bearer ${tokenFor(user)}`) : call;
  }

  function createUser(email, role) {
    const id = Number(db.prepare(`
      INSERT INTO users (first_name, last_name, email, password_hash, role)
      VALUES ('Test', ?, ?, 'test-only-placeholder', ?)
    `).run(role, email, role).lastInsertRowid);

    return { id, role };
  }

  function linkSpecialist(user, type, selectedChildId = childId) {
    db.prepare(`
      INSERT INTO child_specialist_links (child_id, specialist_id, specialist_type)
      VALUES (?, ?, ?)
    `).run(selectedChildId, user.id, type);
  }

  function insertObservation(author, changes = {}) {
    const row = {
      child_id: childId,
      author_id: author.id,
      author_type: 'Teacher',
      observation_date: '2026-12-10',
      title: 'Stored note',
      development_area: 'Academic',
      observation_text: 'Stored text.',
      ...changes
    };

    return Number(db.prepare(`
      INSERT INTO observations (
        child_id, author_id, author_type, observation_date,
        title, development_area, observation_text
      )
      VALUES (
        @child_id, @author_id, @author_type, @observation_date,
        @title, @development_area, @observation_text
      )
    `).run(row).lastInsertRowid);
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS total FROM observations').get().total;
  }

  function rowOf(id) {
    return db.prepare('SELECT * FROM observations WHERE id = ?').get(id);
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);
    seedChildSpecialistLinks(db);

    const findUser = db.prepare('SELECT id, role FROM users WHERE email = ?');
    parent = findUser.get('parent@example.test');
    specialist = findUser.get('specialist@example.test');

    childId = db.prepare('SELECT child_id FROM child_specialist_links').get().child_id;

    otherParent = createUser('other-parent@example.test', 'parent');
    otherSpecialist = createUser('other-specialist@example.test', 'specialist');
    childUser = createUser('child-account@example.test', 'child');
    linkChildAccount(db, childId, childUser.id);

    otherChildId = Number(db.prepare(`
      INSERT INTO children (parent_id, first_name, last_name, date_of_birth, grade)
      VALUES (?, 'Other', 'Child', '2018-05-05', '2')
    `).run(otherParent.id).lastInsertRowid);

    app = createApp(db, { jwtSecret });
  });

  afterEach(() => {
    db?.close();
  });

  describe('POST /api/observations', () => {
    test('creates an observation for a linked specialist with the author from the session', async () => {
      const response = await as(specialist, 'post', '/api/observations')
        .send({ ...validBody(), author_id: parent.id, author_type: 'Parent' });

      expect(response.status).toBe(201);
      expect(response.body.observation).toMatchObject({
        child_id: childId,
        author_id: specialist.id,
        author_type: 'Teacher',
        observation_date: '2026-12-14',
        title: 'Reading practice',
        development_area: 'Academic',
        updated_at: null,
        edited: false,
        can_edit: true
      });
      expect(response.body.observation.author_name).toBeTruthy();
      expect(count()).toBe(1);
    });

    test('trims text fields before saving', async () => {
      const response = await as(specialist, 'post', '/api/observations')
        .send({ ...validBody(), title: '  Spaced  ', observation_text: '  Note  ' });

      expect(response.status).toBe(201);
      expect(response.body.observation.title).toBe('Spaced');
      expect(response.body.observation.observation_text).toBe('Note');
    });

    test.each([
      ['observation_date', undefined],
      ['observation_date', '2026-02-30'],
      ['observation_date', '14/12/2026'],
      ['title', undefined],
      ['title', '   '],
      ['title', 'x'.repeat(121)],
      ['development_area', undefined],
      ['development_area', 'Cooking'],
      ['observation_text', ''],
      ['observation_text', 42]
    ])('rejects an invalid %s (%p) without saving', async (field, value) => {
      const body = validBody();

      if (value === undefined) {
        delete body[field];
      } else {
        body[field] = value;
      }

      const response = await as(specialist, 'post', '/api/observations').send(body);

      expect(response.status).toBe(400);
      expect(response.body.field).toBe(field);
      expect(count()).toBe(0);
    });

    test('rejects a missing child without saving', async () => {
      const { child_id: _ignored, ...body } = validBody();
      const response = await as(specialist, 'post', '/api/observations').send(body);

      expect(response.status).toBe(400);
      expect(response.body.field).toBe('child_id');
      expect(count()).toBe(0);
    });

    test('rejects a specialist who is not linked to the child', async () => {
      const response = await as(otherSpecialist, 'post', '/api/observations').send(validBody());

      expect(response.status).toBe(403);
      expect(count()).toBe(0);
    });

    test('rejects a specialist after the link is removed', async () => {
      removeChildSpecialistLink(db, childId, specialist.id);

      const response = await as(specialist, 'post', '/api/observations').send(validBody());

      expect(response.status).toBe(403);
      expect(count()).toBe(0);
    });

    test.each([
      ['parent', () => parent, 403],
      ['child', () => childUser, 403],
      ['anonymous user', () => null, 401]
    ])('rejects a %s', async (_name, user, status) => {
      const response = await as(user(), 'post', '/api/observations').send(validBody());

      expect(response.status).toBe(status);
      expect(count()).toBe(0);
    });
  });

  describe('GET /api/observations', () => {
    test('returns the child’s observations newest first for the parent and linked specialists', async () => {
      linkSpecialist(otherSpecialist, 'Psychologist');
      insertObservation(specialist, { observation_date: '2026-12-01', title: 'Older' });
      insertObservation(otherSpecialist, {
        author_type: 'Psychologist',
        observation_date: '2026-12-12',
        title: 'Newer'
      });
      insertObservation(otherSpecialist, { child_id: otherChildId, title: 'Other child' });

      for (const user of [parent, specialist, otherSpecialist]) {
        const response = await as(user, 'get', `/api/observations?childId=${childId}`);

        expect(response.status).toBe(200);
        expect(response.body.observations.map(item => item.title)).toEqual(['Newer', 'Older']);
      }

      const response = await as(specialist, 'get', `/api/observations?childId=${childId}`);
      expect(response.body.observations[0]).toMatchObject({
        author_type: 'Psychologist',
        development_area: 'Academic',
        can_edit: false
      });
      expect(response.body.observations[1].can_edit).toBe(true);
    });

    test.each([
      ['another parent', () => otherParent],
      ['an unlinked specialist', () => otherSpecialist],
      ['a child', () => childUser]
    ])('rejects %s', async (_name, user) => {
      insertObservation(specialist);

      const response = await as(user(), 'get', `/api/observations?childId=${childId}`);

      expect(response.status).toBe(403);
      expect(response.body.observations).toBeUndefined();
    });

    test('stops returning observations as soon as the specialist is unlinked', async () => {
      insertObservation(specialist);
      removeChildSpecialistLink(db, childId, specialist.id);

      const response = await as(specialist, 'get', `/api/observations?childId=${childId}`);

      expect(response.status).toBe(403);
    });

    test('requires a valid child ID', async () => {
      const response = await as(parent, 'get', '/api/observations?childId=abc');

      expect(response.status).toBe(400);
    });

    describe('filters', () => {
      beforeEach(() => {
        linkSpecialist(otherSpecialist, 'Psychologist');
        insertObservation(specialist, { observation_date: '2026-12-01', title: 'A', development_area: 'Academic' });
        insertObservation(specialist, { observation_date: '2026-12-10', title: 'B', development_area: 'Health' });
        insertObservation(otherSpecialist, {
          author_type: 'Psychologist',
          observation_date: '2026-12-20',
          title: 'C',
          development_area: 'Health'
        });
      });

      async function titles(query) {
        const response = await as(parent, 'get', `/api/observations?childId=${childId}&${query}`);
        expect(response.status).toBe(200);
        return response.body.observations.map(item => item.title);
      }

      test('filters by author type', async () => {
        expect(await titles('authorType=psychologist')).toEqual(['C']);
      });

      test('filters by development area', async () => {
        expect(await titles('area=Health')).toEqual(['C', 'B']);
      });

      test('includes both boundary days of the date range', async () => {
        expect(await titles('from=2026-12-01&to=2026-12-10')).toEqual(['B', 'A']);
      });

      test('combines filters', async () => {
        expect(await titles('area=Health&from=2026-12-11')).toEqual(['C']);
      });

      test.each([
        ['from=2026-12-20&to=2026-12-01', 'from'],
        ['from=2026-13-01', 'from'],
        ['to=yesterday', 'to']
      ])('rejects an invalid range %s', async (query, field) => {
        const response = await as(parent, 'get', `/api/observations?childId=${childId}&${query}`);

        expect(response.status).toBe(400);
        expect(response.body.field).toBe(field);
      });
    });
  });

  describe('PATCH /api/observations/:id', () => {
    test('lets the author edit and marks the observation as edited', async () => {
      const id = insertObservation(specialist);

      const response = await as(specialist, 'patch', `/api/observations/${id}`)
        .send({ title: 'Updated title', development_area: 'Health' });

      expect(response.status).toBe(200);
      expect(response.body.observation).toMatchObject({
        id,
        title: 'Updated title',
        development_area: 'Health',
        observation_text: 'Stored text.',
        edited: true
      });
      expect(response.body.observation.updated_at).toMatch(
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
      );
    });

    test.each([
      ['another linked specialist', () => otherSpecialist, true, 403],
      ['the parent', () => parent, false, 403],
      ['a child', () => childUser, false, 403],
      ['an anonymous user', () => null, false, 401]
    ])('rejects %s and keeps the record unchanged', async (_name, user, link, status) => {
      if (link) {
        linkSpecialist(otherSpecialist, 'Psychologist');
      }

      const id = insertObservation(specialist);
      const before = rowOf(id);

      const response = await as(user(), 'patch', `/api/observations/${id}`)
        .send({ title: 'Changed' });

      expect(response.status).toBe(status);
      expect(rowOf(id)).toEqual(before);
    });

    test('rejects the author after the link is removed', async () => {
      const id = insertObservation(specialist);
      const before = rowOf(id);
      removeChildSpecialistLink(db, childId, specialist.id);

      const response = await as(specialist, 'patch', `/api/observations/${id}`)
        .send({ title: 'Changed' });

      expect(response.status).toBe(403);
      expect(rowOf(id)).toEqual(before);
    });

    test.each([
      [{ child_id: 999 }, 'child_id'],
      [{ author_id: 999 }, 'author_id'],
      [{ author_type: 'Parent' }, 'author_type'],
      [{ title: ' ' }, 'title'],
      [{ observation_date: '2026-02-30' }, 'observation_date'],
      [{ development_area: 'Cooking' }, 'development_area']
    ])('rejects %p without changing the record', async (body, field) => {
      const id = insertObservation(specialist);
      const before = rowOf(id);

      const response = await as(specialist, 'patch', `/api/observations/${id}`).send(body);

      expect(response.status).toBe(400);
      expect(response.body.field).toBe(field);
      expect(rowOf(id)).toEqual(before);
    });

    test('rejects an empty update', async () => {
      const id = insertObservation(specialist);

      const response = await as(specialist, 'patch', `/api/observations/${id}`).send({});

      expect(response.status).toBe(400);
      expect(rowOf(id).updated_at).toBeNull();
    });

    test('returns 404 for a missing observation', async () => {
      const response = await as(specialist, 'patch', '/api/observations/9999')
        .send({ title: 'Changed' });

      expect(response.status).toBe(404);
    });
  });
});