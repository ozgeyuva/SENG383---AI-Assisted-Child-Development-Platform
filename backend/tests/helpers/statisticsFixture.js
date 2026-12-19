const jwt = require('jsonwebtoken');
const { createApp } = require('../../src/app');
const { createDatabase } = require('../../src/db/database');

function statisticsFixture() {
  const db = createDatabase();
  const jwtSecret = 'synthetic-statistics-secret';
  const addUser = (email, role) => Number(db.prepare(`
    INSERT INTO users(first_name,last_name,email,password_hash,role)
    VALUES ('Test','Statistics',?,'test-only',?)
  `).run(email, role).lastInsertRowid);
  const parent = addUser('parent@example.test', 'parent');
  const otherParent = addUser('other-parent@example.test', 'parent');
  const specialist = addUser('specialist@example.test', 'specialist');
  const otherSpecialist = addUser('other-specialist@example.test', 'specialist');
  const childUser = addUser('child@example.test', 'child');
  const addChild = owner => Number(db.prepare(`
    INSERT INTO children(parent_id,first_name,last_name,date_of_birth,grade)
    VALUES (?,'Child','Statistics','2018-01-01','3')
  `).run(owner).lastInsertRowid);
  const childId = addChild(parent);
  const otherChildId = addChild(otherParent);
  db.prepare("INSERT INTO child_specialist_links(child_id,specialist_id,specialist_type) VALUES (?,?,'Educator')")
    .run(childId, specialist);
  const token = (id = parent, role = 'parent', options = {}) => jwt.sign({ role }, jwtSecret, {
    subject: String(id), expiresIn: '1h', ...options,
  });
  const addTask = (fields = {}) => Number(db.prepare(`
    INSERT INTO tasks(child_id,assigned_by,title,description,category,due_date,status,created_at,completed_at)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(fields.childId ?? childId, fields.assignedBy ?? parent,
    'Synthetic task', 'Statistics fixture', fields.category ?? 'Academic',
    fields.dueDate ?? '2026-12-14', fields.status ?? 'Not Started',
    fields.createdAt ?? '2026-12-01 10:00:00', fields.completedAt ?? null).lastInsertRowid);
  return { db, app: createApp(db, { jwtSecret }), parent, otherParent, specialist,
    otherSpecialist, childUser, childId, otherChildId, token, addTask };
}

module.exports = { statisticsFixture };
