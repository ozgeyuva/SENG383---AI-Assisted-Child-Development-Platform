const express = require('express');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');

const editableFields = ['observation_date', 'title', 'development_area', 'observation_text'];
const limits = { title: 120, observation_text: 5000 };

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(value + 'T00:00:00.000Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseId(value) {
    const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function createObservationsRouter(db, options = {}) {
    const router = express.Router();

    router.use(
        createRequireAuth(options),
        createRequireRole(db, ['parent', 'specialist'])
    );

    const specialistOnly = createRequireRole(db, ['specialist']);

    function canReadChild(childId, { userId, role }) {
        if (role === 'parent') {
            return Boolean(db.prepare(
                'SELECT id FROM children WHERE id = ? AND parent_id = ?'
            ).get(childId, userId));
        }

        return Boolean(findLink(childId, userId));
    }

    function findLink(childId, specialistId) {
        return db.prepare(`
            SELECT specialist_type
            FROM child_specialist_links
            WHERE child_id = ? AND specialist_id = ?
        `).get(childId, specialistId);
    }

    function developmentAreas() {
        return db.prepare('SELECT name FROM task_categories ORDER BY name')
            .all()
            .map(row => row.name);
    }

    function validateFields(body, required) {
        if (required || 'observation_date' in body) {
            if (!isValidDate(body.observation_date)) {
                return { error: 'Enter a valid date in YYYY-MM-DD format.', field: 'observation_date' };
            }
        }

        for (const field of ['title', 'observation_text']) {
            if (required || field in body) {
                const value = body[field];

                if (typeof value !== 'string' || value.trim() === '') {
                    return { error: 'This field is required.', field };
                }

                if (value.trim().length > limits[field]) {
                    return { error: `Use at most ${limits[field]} characters.`, field };
                }
            }
        }

        if (required || 'development_area' in body) {
            if (!developmentAreas().includes(body.development_area)) {
                return { error: 'Select a valid development area.', field: 'development_area' };
            }
        }

        return null;
    }

    function toResponse(row, auth) {
        const {
            author_first_name: firstName,
            author_last_name: lastName,
            ...observation
        } = row;

        return {
            ...observation,
            author_name: [firstName, lastName].filter(Boolean).join(' '),
            edited: observation.updated_at !== null,
            can_edit: auth.role === 'specialist' && observation.author_id === auth.userId
        };
    }

    const selectColumns = `
        SELECT observations.id, observations.child_id, observations.author_id,
               observations.author_type, observations.observation_date,
               observations.title, observations.development_area,
               observations.observation_text, observations.created_at,
               observations.updated_at,
               users.first_name AS author_first_name,
               users.last_name AS author_last_name
        FROM observations
        JOIN users ON users.id = observations.author_id
    `;

    function findObservation(id) {
        return db.prepare(selectColumns + ' WHERE observations.id = ?').get(id);
    }

    router.get('/', (req, res, next) => {
        try {
            const { childId, authorType, area, from, to } = req.query;
            const id = parseId(childId);

            if (!id) {
                return res.status(400).json({ error: 'Invalid child ID.', field: 'childId' });
            }

            for (const [field, value] of [['from', from], ['to', to]]) {
                if (value !== undefined && !isValidDate(value)) {
                    return res.status(400).json({ error: 'Use YYYY-MM-DD format.', field });
                }
            }

            if (from && to && from > to) {
                return res.status(400).json({ error: 'The start date must be before the end date.', field: 'from' });
            }

            for (const [field, value] of [['authorType', authorType], ['area', area]]) {
                if (value !== undefined && typeof value !== 'string') {
                    return res.status(400).json({ error: 'Invalid filter.', field });
                }
            }

            if (!canReadChild(id, req.auth)) {
                return res.status(403).json({ error: 'Child profile is not accessible.' });
            }

            const conditions = ['observations.child_id = ?'];
            const values = [id];

            if (authorType) {
                conditions.push('observations.author_type = ? COLLATE NOCASE');
                values.push(authorType.trim());
            }

            if (area) {
                conditions.push('observations.development_area = ?');
                values.push(area);
            }

            if (from) {
                conditions.push('observations.observation_date >= ?');
                values.push(from);
            }

            if (to) {
                conditions.push('observations.observation_date <= ?');
                values.push(to);
            }

            const observations = db.prepare(`
                ${selectColumns}
                WHERE ${conditions.join(' AND ')}
                ORDER BY observations.observation_date DESC, observations.id DESC
            `).all(...values).map(row => toResponse(row, req.auth));

            return res.json({ observations });
        } catch (error) {
            return next(error);
        }
    });

    router.post('/', specialistOnly, (req, res, next) => {
        try {
            const body = req.body || {};
            const childId = parseId(body.child_id);

            if (!childId) {
                return res.status(400).json({ error: 'Select a child.', field: 'child_id' });
            }

            const link = findLink(childId, req.auth.userId);

            if (!link) {
                return res.status(403).json({ error: 'You are not linked to this child.' });
            }

            const invalid = validateFields(body, true);

            if (invalid) {
                return res.status(400).json(invalid);
            }

            const result = db.prepare(`
                INSERT INTO observations (
                    child_id, author_id, author_type, observation_date,
                    title, development_area, observation_text
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
                childId,
                req.auth.userId,
                link.specialist_type,
                body.observation_date,
                body.title.trim(),
                body.development_area,
                body.observation_text.trim()
            );

            const observation = findObservation(result.lastInsertRowid);
            return res.status(201).json({ observation: toResponse(observation, req.auth) });
        } catch (error) {
            return next(error);
        }
    });

    router.patch('/:id', specialistOnly, (req, res, next) => {
        try {
            const id = parseId(req.params.id);
            const body = req.body || {};

            if (!id) {
                return res.status(400).json({ error: 'Invalid observation ID.' });
            }

            const existing = findObservation(id);

            if (!existing) {
                return res.status(404).json({ error: 'Observation not found.' });
            }

            if (existing.author_id !== req.auth.userId || !findLink(existing.child_id, req.auth.userId)) {
                return res.status(403).json({ error: 'You can only edit your own observations for linked children.' });
            }

            const unknown = Object.keys(body).find(field => !editableFields.includes(field));

            if (unknown) {
                return res.status(400).json({ error: 'This field cannot be changed.', field: unknown });
            }

            const changes = editableFields.filter(field => field in body);

            if (changes.length === 0) {
                return res.status(400).json({ error: 'No changes provided.' });
            }

            const invalid = validateFields(body, false);

            if (invalid) {
                return res.status(400).json(invalid);
            }

            const values = changes.map(field => typeof body[field] === 'string' && field !== 'development_area'
                ? body[field].trim()
                : body[field]);

            db.prepare(`
                UPDATE observations
                SET ${changes.map(field => field + ' = ?').join(', ')}
                WHERE id = ?
            `).run(...values, id);

            return res.json({ observation: toResponse(findObservation(id), req.auth) });
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

module.exports = { createObservationsRouter };