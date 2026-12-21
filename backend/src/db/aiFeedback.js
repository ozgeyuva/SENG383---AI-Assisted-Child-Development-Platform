function saveAiSummary(db, { userId, childId, audience, weekStart, text, sources }) {
    const result = db.prepare(`
        INSERT INTO ai_summaries (
            user_id, child_id, audience, week_start, summary_text, sources_json
        ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, childId, audience, weekStart, text,
        JSON.stringify(sources.map(({ type, id }) => ({ type, id }))));

    return Number(result.lastInsertRowid);
}

function findAiSummary(db, summaryId, userId) {
    return db.prepare(`
        SELECT id, user_id, child_id, audience, week_start, sources_json
        FROM ai_summaries WHERE id = ? AND user_id = ?
    `).get(summaryId, userId);
}

function saveAiFeedback(db, { summaryId, userId, rating }) {
    db.prepare(`
        INSERT INTO ai_feedback (summary_id, user_id, rating) VALUES (?, ?, ?)
        ON CONFLICT (summary_id, user_id) DO UPDATE SET
            rating = excluded.rating, updated_at = CURRENT_TIMESTAMP
        WHERE ai_feedback.rating <> excluded.rating
    `).run(summaryId, userId, rating);

    return db.prepare(`
        SELECT summary_id, rating FROM ai_feedback
        WHERE summary_id = ? AND user_id = ?
    `).get(summaryId, userId);
}

module.exports = { saveAiSummary, findAiSummary, saveAiFeedback };
