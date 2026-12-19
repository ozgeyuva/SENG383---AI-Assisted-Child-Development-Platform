const cards = [
    {
        id: 'task-check-in',
        category: 'Academic',
        title: 'Choose one task to revisit',
        explanation: 'Some tasks are still open. Pick one together and agree on a small first step.',
        matches: record =>
            record.type === 'task' && record.status !== 'Completed'
    },
    {
        id: 'reflect-on-progress',
        category: 'Academic',
        title: 'Share a highlight from the week',
        explanation: 'Look back at a completed task together and talk about what helped.',
        matches: record =>
            record.type === 'task' && record.status === 'Completed'
    },
    {
        id: 'activity-calendar',
        category: 'Extracurricular',
        title: 'Review the activity calendar',
        explanation: 'Look at the scheduled activities together and choose one to discuss or prepare for.',
        matches: record => record.type === 'event'
    },
    {
        id: 'observation-follow-up',
        category: 'Academic',
        title: 'Prepare a question for the specialist',
        explanation: 'Review a weekly observation and write down a question for the next conversation.',
        matches: record => record.type === 'observation'
    },
    {
        id: 'document-review',
        category: 'Academic',
        title: 'Review this week’s documents',
        explanation: 'Read the new documents and note any questions to discuss with the team.',
        matches: record => record.type === 'document'
    }
];

function availableCards(records) {
    return cards
        .filter(card => records.some(card.matches))
        .map(({ id, category, title, explanation }) => ({
            id,
            category,
            title,
            explanation
        }));
}

function visibleCards(db, userId, childId, weekStart, cards) {
    const dismissed = db.prepare(`
        SELECT suggestion_id
        FROM ai_suggestion_dismissals
        WHERE user_id = ?
          AND child_id = ?
          AND week_start = ?
    `).all(userId, childId, weekStart);

    const hidden = new Set(
        dismissed.map(row => row.suggestion_id)
    );

    return cards.filter(card => !hidden.has(card.id));
}

module.exports = { availableCards, visibleCards };