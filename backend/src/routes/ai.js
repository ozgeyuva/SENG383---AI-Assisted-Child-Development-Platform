const express = require('express');
const { createRequireAuth } = require('../middleware/auth');
const { createRequireRole } = require('../middleware/access');
const { collectAccessibleRecords } = require('../ai/records');
const { buildPrompt } = require('../ai/prompts');
const { applyOutputRules, disclaimer } = require('../ai/safety');
const { createAiProvider } = require('../ai/providers');
const { availableCards, visibleCards } = require('../ai/suggestions');
const failureMessage = 'The AI summary could not be generated. Please try again.';

function parseMonday(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const date = new Date(value + 'T00:00:00.000Z');

    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCDay() !== 1) {
        return null;
    }

    date.setUTCDate(date.getUTCDate() + 6);
    return { weekStart: value, weekEnd: date.toISOString().slice(0, 10) };
}

function withTimeout(promise, milliseconds) {
    let timer;

    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('AI provider timed out')), milliseconds);
        })
    ]).finally(() => clearTimeout(timer));
}

function createAiRouter(db, options = {}) {
    const router = express.Router();
    const provider = createAiProvider(options);
    const timeout = options.aiTimeoutMs || 15000;

    router.use(
        createRequireAuth(options),
        createRequireRole(db, ['parent', 'specialist'])
    );

    function canAccessChild(childId, { userId, role }) {
        const account = db.prepare('SELECT role FROM users WHERE id = ?').get(userId);
        if (account?.role !== role) return false;

        const query = role === 'parent'
            ? 'SELECT 1 FROM children WHERE id = ? AND parent_id = ?'
            : 'SELECT 1 FROM child_specialist_links WHERE child_id = ? AND specialist_id = ?';

        return Boolean(db.prepare(query).get(childId, userId));
    }

        router.post('/suggestions/dismiss', createRequireRole(db, ['parent']), (req, res) => {
        const {
            child_id: childId,
            week_start: start,
            suggestion_id: id
        } = req.body || {};

        const week = parseMonday(start);

        if (
            !week ||
            !Number.isSafeInteger(childId) ||
            childId < 1 ||
            typeof id !== 'string'
        ) {
            return res.status(400).json({
                error: 'Invalid suggestion details.'
            });
        }

        if (!canAccessChild(childId, req.auth)) {
            return res.status(403).json({
                error: 'Child profile is not accessible.'
            });
        }

        const { userId } = req.auth;

        const records = collectAccessibleRecords(db, {
            childId,
            userId,
            ...week
        });

        if (!availableCards(records).some(card => card.id === id)) {
            return res.status(400).json({
                error: 'Unknown suggestion for this week.'
            });
        }

        db.prepare(`
            INSERT INTO ai_suggestion_dismissals (
                user_id, child_id, week_start, suggestion_id
            )
            VALUES (?, ?, ?, ?)
            ON CONFLICT DO NOTHING
        `).run(userId, childId, start, id);

        return res.json({
            status: 'dismissed',
            suggestion_id: id
        });
    });
    router.post('/summaries', async (req, res, next) => {
        try {
            const { child_id: childId, week_start: weekStartInput } = req.body || {};

            if (!Number.isSafeInteger(childId) || childId < 1) {
                return res.status(400).json({ error: 'Select a child.', field: 'child_id' });
            }

            const week = parseMonday(weekStartInput);

            if (!week) {
                return res.status(400).json({ error: 'week_start must be a Monday in YYYY-MM-DD format.', field: 'week_start' });
            }

            if (!canAccessChild(childId, req.auth)) {
                return res.status(403).json({ error: 'Child profile is not accessible.' });
            }

            const { role, userId } = req.auth;
            const records = collectAccessibleRecords(db, { childId, userId, ...week });
            const base = { child_id: childId, week_start: week.weekStart, week_end: week.weekEnd };

            if (records.length === 0) {
                return res.json({
                    ...base,
                    status: 'no_records',
                    message: 'There are no records for this week yet.',
                    summary: null
                });
            }

            const prompt = buildPrompt(role, { ...week, records });
            const suggestions = role === 'parent' ? availableCards(records) : [];
            const controller = new AbortController();
            let output;

            try {
                output = await withTimeout(provider.generate({
                    role,
                    prompt,
                    records,
                    suggestions,
                    signal: controller.signal
                }), timeout);
            } catch {
                return res.status(502).json({
                    ...base,
                    status: 'failed',
                    error: failureMessage
                });
            } finally {
                controller.abort();
            }

            if (!canAccessChild(childId, req.auth)) {
                return res.status(403).json({
                    error: 'Child profile is not accessible.'
                });
            }

            const current = collectAccessibleRecords(db, {
                childId, userId, ...week
            });

            if (JSON.stringify(current) !== JSON.stringify(records)) {
                return res.status(409).json({
                    error: 'Records changed. Generate a new summary.'
                });
            }

            const text = typeof output === 'string'
                ? output
                : output?.text;

            const checked = applyOutputRules(
                typeof text === 'string' ? text : ''
            );

            if (!checked.text) {
                return res.status(502).json({ ...base, status: 'failed', error: failureMessage });
            }
                        const cards = Array.isArray(output?.suggestions)
                ? suggestions.filter(card =>
                    output.suggestions.some(item => item?.id === card.id)
                )
                : suggestions;
            return res.json({
                ...base,
                status: 'ok',
                summary: {
                    ai_generated: true,
                    audience: role,
                    provider: provider.name,
                    text: checked.text,
                    disclaimer,
                    removed_sentences: checked.removed,
                                                            ...(role === 'parent' && {
                        suggestions: visibleCards(
                            db, userId, childId, week.weekStart, cards
                        )
                    }),
                    sources: records.map(({ type, id, date, title }) => ({ type, id, date, title }))
                }
            });
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

module.exports = { createAiRouter };
