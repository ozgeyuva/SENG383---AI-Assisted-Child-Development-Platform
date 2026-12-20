const express = require('express');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');
const { findChildIdForUser } = require('../db/childAccounts');
const { completeTaskForChild, startTaskForChild } = require('../db/tasks');

function createTasksRouter(db, options = {}) {
  const router = express.Router();

  router.use(createRequireAuth(options));
  const requireTaskAccessRole = createRequireRole(db, ['parent', 'specialist']);
  const requireChildRole = createRequireRole(db, ['child']);
  const requireSpecialistRole = createRequireRole(db, ['specialist']);

  // Search only currently linked children and the authenticated specialist's assignments.
  router.get('/assigned', requireSpecialistRole, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const { search = '' } = req.query;
      if (typeof search !== 'string' || search.length > 200 ||
          Object.keys(req.query).some(key => key.startsWith('search['))) {
        return res.status(400).json({ error: 'Search must be text of at most 200 characters.', field: 'search' });
      }
      const normalize = value => value.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
      const query = normalize(search);
      const tasks = db.prepare(`
        SELECT t.*, c.first_name AS child_first_name, c.last_name AS child_last_name
        FROM tasks t JOIN children c ON c.id = t.child_id
        WHERE t.assigned_by = ? AND EXISTS (
          SELECT 1 FROM child_specialist_links l
          WHERE l.child_id = t.child_id AND l.specialist_id = ?
        ) ORDER BY t.due_date ASC, t.id ASC
      `).all(req.auth.userId, req.auth.userId).filter(task =>
        normalize(task.title).includes(query) ||
        normalize(task.child_first_name + ' ' + task.child_last_name).includes(query)
      );
      return res.json({ tasks });
    } catch (error) { return next(error); }
  });

  // Child identity always comes from the current account mapping, not request data.
  const listOwnTasks = db.transaction((userId) => {
    const childId = findChildIdForUser(db, userId);
    if (!childId) return null;
    return db.prepare(`
      SELECT id, child_id, assigned_by, title, description, category,
             due_date, status, created_at, completed_at
      FROM tasks WHERE child_id = ? ORDER BY due_date ASC, id ASC
    `).all(childId);
  });

  router.get('/mine', requireChildRole, (req, res, next) => {
    try {
      const tasks = listOwnTasks(req.auth.userId);
      if (!tasks) return res.status(403).json({ error: 'Child profile is not accessible' });
      return res.json({ tasks });
    } catch (error) { return next(error); }
  });

  const completeOwnTask = db.transaction((userId, taskId) => {
    const childId = findChildIdForUser(db, userId);
    return childId ? completeTaskForChild(db, taskId, childId) : null;
  });

  const startOwnTask = db.transaction((userId, taskId) => {
    const childId = findChildIdForUser(db, userId);
    if (!childId) return { task: null };
    const current = db.prepare('SELECT status FROM tasks WHERE id = ? AND child_id = ?')
      .get(taskId, childId);
    if (!current) return { task: null };
    if (current.status === 'Completed') return { conflict: true };
    return { task: startTaskForChild(db, taskId, childId) };
  });

  router.patch('/:taskId/start', requireChildRole, (req, res, next) => {
    try {
      const { taskId } = req.params;
      if (!/^[1-9]\d*$/.test(taskId) || !Number.isSafeInteger(Number(taskId))) {
        return res.status(400).json({ error: 'Invalid task ID', field: 'taskId' });
      }
      const result = startOwnTask.immediate(req.auth.userId, Number(taskId));
      if (result.conflict) {
        return res.status(409).json({ error: 'Completed tasks cannot be started again.' });
      }
      if (!result.task) return res.status(403).json({ error: 'Task is not accessible' });
      return res.json({ task: result.task });
    } catch (error) { return next(error); }
  });

  router.patch('/:taskId/complete', requireChildRole, (req, res, next) => {
    try {
      const { taskId } = req.params;
      if (!/^[1-9]\d*$/.test(taskId) || !Number.isSafeInteger(Number(taskId))) {
        return res.status(400).json({ error: 'Invalid task ID', field: 'taskId' });
      }
      const task = completeOwnTask.immediate(req.auth.userId, Number(taskId));
      if (!task) return res.status(403).json({ error: 'Task is not accessible' });
      return res.json({ task });
    } catch (error) { return next(error); }
  });

  function findAccessibleChild(childId, { role, userId }) {
    const query = role === 'parent'
      ? 'SELECT 1 FROM children WHERE id = ? AND parent_id = ?'
      : 'SELECT 1 FROM child_specialist_links WHERE child_id = ? AND specialist_id = ?';
    return db.prepare(query).get(childId, userId);
  }

  const listTasks = db.transaction((childId, auth) => {
    if (!findAccessibleChild(childId, auth)) return null;

    const assignerFilter = auth.role === 'specialist' ? 'AND assigned_by = ?' : '';
    const params = auth.role === 'specialist' ? [childId, auth.userId] : [childId];
    return db.prepare(`
      SELECT id, child_id, assigned_by, title, description, category,
             due_date, status, created_at, completed_at
      FROM tasks WHERE child_id = ? ${assignerFilter}
      ORDER BY due_date ASC, id ASC
    `).all(...params);
  });

  router.get('/', requireTaskAccessRole, (req, res, next) => {
    // Completion changes in another session; do not retain child task responses in caches.
    res.set('Cache-Control', 'no-store');
    try {
      const { childId } = req.query;
      if (typeof childId !== 'string' || !/^[1-9]\d*$/.test(childId) ||
          !Number.isSafeInteger(Number(childId))) {
        return res.status(400).json({ error: 'Invalid child ID', field: 'childId' });
      }

      const tasks = listTasks(Number(childId), req.auth);
      if (!tasks) {
        return res.status(403).json({ error: 'Child profile is not accessible' });
      }

      return res.status(200).json({ tasks });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/categories', requireTaskAccessRole, (req, res, next) => {
    try {
      const categories = db.prepare('SELECT name FROM task_categories ORDER BY name')
        .all().map(category => category.name);
      return res.status(200).json({ categories });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/', requireTaskAccessRole, (req, res, next) => {
    try {
      const { child_id, title, description, category, due_date } = req.body || {};

      if (!Number.isSafeInteger(child_id) || child_id < 1) {
        return res.status(400).json({
          error: 'Child ID must be a positive integer.',
          field: 'child_id'
        });
      }

      if (!findAccessibleChild(child_id, req.auth)) {
        return res.status(403).json({ error: 'Child profile is not accessible' });
      }

      const errors = {};
      for (const [field, value, label] of [
        ['title', title, 'Title'],
        ['description', description, 'Description'],
        ['category', category, 'Category'],
        ['due_date', due_date, 'Due date']
      ]) {
        if (typeof value !== 'string' || value.trim() === '') {
          errors[field] = `${label} is required and must be text.`;
        }
      }

      if (Object.keys(errors).length) {
        const field = Object.keys(errors)[0];
        return res.status(400).json({ error: errors[field], field, errors });
      }

      if (title.trim().length > 120) {
        const error = 'Title must be at most 120 characters.';
        return res.status(400).json({ error, field: 'title', errors: { title: error } });
      }

      const dueDate = due_date.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
        return res.status(400).json({
          error: 'Due date must use YYYY-MM-DD format.', field: 'due_date'
        });
      }

      const parsedDate = new Date(`${dueDate}T00:00:00.000Z`);
      if (Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== dueDate) {
        return res.status(400).json({ error: 'Invalid due date.', field: 'due_date' });
      }

      const selectedCategory = category.trim();
      if (!db.prepare('SELECT name FROM task_categories WHERE name = ?')
        .get(selectedCategory)) {
        return res.status(400).json({ error: 'Invalid category.', field: 'category' });
      }

      const task = db.transaction(() => {
        if (!findAccessibleChild(child_id, req.auth)) return null;

        return db.prepare(`
          INSERT INTO tasks (child_id, assigned_by, title, description, category, due_date)
          VALUES (?, ?, ?, ?, ?, ?)
          RETURNING *
        `).get(child_id, req.auth.userId, title.trim(), description.trim(), selectedCategory, dueDate);
      }).immediate();
      if (!task) {
        return res.status(403).json({ error: 'Child profile is not accessible' });
      }

      return res.status(201).json({ task });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createTasksRouter };
