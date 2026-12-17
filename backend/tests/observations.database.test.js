const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDatabase } = require('../src/db/database');
const { removeChildSpecialistLink } = require('../src/db/childSpecialistLinks');
const {
  seedUser,
  seedChildren,
  seedChildSpecialistLinks
} = require('../src/db/seed');

describe('Observation database', () => {
  let db;
  let childId;
  let specialistId;

  function insertObservation(changes = {}) {
    const observation = {
      child_id: childId,
      author_id: specialistId,
      author_type: 'Teacher',
      observation_date: '2026-12-14',
      title: 'Reading practice',
      development_area: 'Language',
      observation_text: 'Read two short stories aloud with support.',
      ...changes
    };

    return db.prepare(`
      INSERT INTO observations (
        child_id, author_id, author_type, observation_date,
        title, development_area, observation_text
      )
      VALUES (
        @child_id, @author_id, @author_type, @observation_date,
        @title, @development_area, @observation_text
      )
    `).run(observation);
  }

  function getObservation(id) {
    return db.prepare('SELECT * FROM observations WHERE id = ?').get(id);
  }

  function countObservations() {
    return db.prepare('SELECT COUNT(*) AS total FROM observations').get().total;
  }

  beforeEach(() => {
    db = createDatabase();
    seedUser(db);
    seedChildren(db);
    seedChildSpecialistLinks(db);

    const link = db.prepare(`
      SELECT child_id, specialist_id FROM child_specialist_links
    `).get();

    childId = link.child_id;
    specialistId = link.specialist_id;
  });

  afterEach(() => {
    db?.close();
  });

  test('stores an observation with child, author, date and creation time', () => {
    const result = insertObservation();
    const observation = getObservation(result.lastInsertRowid);

    expect(observation).toMatchObject({
      child_id: childId,
      author_id: specialistId,
      author_type: 'Teacher',
      observation_date: '2026-12-14',
      title: 'Reading practice',
      development_area: 'Language',
      observation_text: 'Read two short stories aloud with support.',
      updated_at: null
    });
    expect(observation.created_at).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
    );
  });

  test.each([
    ['a blank title', { title: '   ' }],
    ['a blank development area', { development_area: '' }],
    ['a blank observation text', { observation_text: ' ' }],
    ['a blank author type', { author_type: '' }],
    ['a missing title', { title: null }],
    ['a non-existent calendar date', { observation_date: '2026-02-30' }],
    ['a date in another format', { observation_date: '14/12/2026' }],
    ['a date with a time', { observation_date: '2026-12-14 10:00:00' }]
  ])('rejects %s without saving', (_name, changes) => {
    expect(() => insertObservation(changes)).toThrow();
    expect(countObservations()).toBe(0);
  });

  test.each([
    ['a nonexistent child', { child_id: -1 }],
    ['a nonexistent author', { author_id: -1 }]
  ])('rejects %s without saving', (_name, changes) => {
    expect(() => insertObservation(changes))
      .toThrow(/FOREIGN KEY constraint failed/);
    expect(countObservations()).toBe(0);
  });

  test('records the modification time when content is updated', () => {
    const { lastInsertRowid: id } = insertObservation();

    db.prepare(`
      UPDATE observations
      SET observation_text = ?, development_area = ?
      WHERE id = ?
    `).run('Read three stories independently.', 'Literacy', id);

    const observation = getObservation(id);

    expect(observation.observation_text).toBe('Read three stories independently.');
    expect(observation.development_area).toBe('Literacy');
    expect(observation.updated_at).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
    );
    expect(observation.updated_at >= observation.created_at).toBe(true);
  });

  test('keeps the record unchanged when an update breaks a rule', () => {
    const { lastInsertRowid: id } = insertObservation();
    const before = getObservation(id);

    expect(() => {
      db.prepare('UPDATE observations SET title = ? WHERE id = ?').run(' ', id);
    }).toThrow();

    expect(getObservation(id)).toEqual(before);
  });

  test.each([
    ['child', 'child_id'],
    ['author', 'author_id'],
    ['author type', 'author_type']
  ])('rejects changing the %s of an observation', (_name, column) => {
    const { lastInsertRowid: id } = insertObservation();
    const before = getObservation(id);
    const value = column === 'author_type' ? 'Therapist' : before[column] + 1000;

    expect(() => {
      db.prepare(`UPDATE observations SET ${column} = ? WHERE id = ?`).run(value, id);
    }).toThrow(/Observation owner cannot be changed/);

    expect(getObservation(id)).toEqual(before);
  });

  test('keeps observations after the specialist link is removed', () => {
    const { lastInsertRowid: id } = insertObservation();

    expect(removeChildSpecialistLink(db, childId, specialistId)).toBe(true);

    expect(getObservation(id)).toMatchObject({
      child_id: childId,
      author_id: specialistId,
      author_type: 'Teacher'
    });
  });

  test('orders a child’s observations by date through the child index', () => {
    insertObservation({ observation_date: '2026-12-15', title: 'Later' });
    insertObservation({ observation_date: '2026-12-01', title: 'Earlier' });

    const titles = db.prepare(`
      SELECT title FROM observations
      WHERE child_id = ?
      ORDER BY observation_date
    `).all(childId).map(row => row.title);

    const plan = db.prepare(`
      EXPLAIN QUERY PLAN
      SELECT id FROM observations
      WHERE child_id = ? AND observation_date BETWEEN ? AND ?
    `).all(childId, '2026-12-01', '2026-12-31')
      .map(row => row.detail)
      .join(' ');

    expect(titles).toEqual(['Earlier', 'Later']);
    expect(plan).toMatch(/idx_observations_child_date/);
  });
});

test('runs the observation migration again on an existing database file', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lumi-observations-'));
  const filename = path.join(directory, 'test.sqlite');

  try {
    const first = createDatabase(filename);
    seedUser(first);
    seedChildren(first);
    seedChildSpecialistLinks(first);

    const link = first.prepare(`
      SELECT child_id, specialist_id FROM child_specialist_links
    `).get();

    first.prepare(`
      INSERT INTO observations (
        child_id, author_id, author_type, observation_date,
        title, development_area, observation_text
      )
      VALUES (?, ?, 'Teacher', '2026-12-14', 'Saved', 'Language', 'Kept after reopening.')
    `).run(link.child_id, link.specialist_id);
    first.close();

    const second = createDatabase(filename);

    try {
      const triggers = second.prepare(`
        SELECT name FROM sqlite_master
        WHERE type = 'trigger' AND tbl_name = 'observations'
        ORDER BY name
      `).all().map(row => row.name);

      expect(second.prepare('SELECT title FROM observations').all())
        .toEqual([{ title: 'Saved' }]);
      expect(triggers).toEqual([
        'trg_observations_owner_immutable',
        'trg_observations_touch_updated_at'
      ]);
    } finally {
      second.close();
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});