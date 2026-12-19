const sharedRules = [
    'Summarize only the records provided below. Do not invent events, tasks or results.',
    'This summary is informational support and must be reviewed by a person.',
    'Do not give a diagnosis, label a condition, recommend medication or treatment, or make decisions on behalf of the family or specialist.',
    'Refer to the child as "the child". Do not include names, contact details or identifiers.',
    'Keep the summary under 150 words.'
];

const templates = {
    parent: {
        audience: 'a parent',
        instructions: [
            'Use warm, plain language without professional jargon.',
            'Describe what happened during the week and which activities were completed or still open.',
            'Mention observations from specialists in neutral terms.'
        ]
    },
    specialist: {
        audience: 'a specialist working with the child',
        instructions: [
            'Use a concise, professional tone.',
            'Group the summary by development area and note task completion and observation themes.',
            'Point out records that may need follow-up without drawing clinical conclusions.'
        ]
    }
};

function formatRecord(record) {
    const parts = [record.date, record.type, record.title];

    if (record.category) parts.push(`category: ${record.category}`);
    if (record.status) parts.push(`status: ${record.status}`);
    if (record.time) parts.push(`time: ${record.time}`);
    if (record.author_type) parts.push(`author type: ${record.author_type}`);
    if (record.text) parts.push(`notes: ${record.text}`);

    return '- ' + parts.join(' | ');
}

function buildPrompt(role, { weekStart, weekEnd, records }) {
    const template = templates[role];

    if (!template) {
        throw new Error('Unsupported summary role');
    }

    return [
        `You are writing a weekly summary for ${template.audience}.`,
        ...template.instructions,
        ...sharedRules,
        `Week: ${weekStart} to ${weekEnd}`,
        'Records:',
        ...records.map(formatRecord)
    ].join('\n');
}

module.exports = { buildPrompt, templates };