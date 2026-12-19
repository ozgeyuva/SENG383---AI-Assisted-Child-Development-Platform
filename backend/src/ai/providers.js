const { createGeminiProvider } = require('./gemini');
function countBy(records, type) {
    return records.filter(record => record.type === type);
}

function createMockProvider() {
    return {
        name: 'mock',
        async generate({ role, records }) {
            const tasks = countBy(records, 'task');
            const completed = tasks.filter(task => task.status === 'Completed').length;
            const events = countBy(records, 'event').length;
            const observations = countBy(records, 'observation');
            const documents = countBy(records, 'document').length;
            const areas = [...new Set(observations.map(item => item.category))].sort();

            if (role === 'specialist') {
                return [
                    `Task completion: ${completed} of ${tasks.length} tasks completed.`,
                    `Schedule: ${events} scheduled activities.`,
                    `Observations: ${observations.length} entries${areas.length ? ` covering ${areas.join(', ')}` : ''}.`,
                    `Documents: ${documents} new documents.`,
                    'Review the linked records for details that may need follow-up.'
                ].join(' ');
            }

            return [
                `This week the child had ${events} scheduled activities and ${tasks.length} tasks, ${completed} of which were completed.`,
                observations.length
                    ? `Specialists shared ${observations.length} observations${areas.length ? ` about ${areas.join(', ')}` : ''}.`
                    : 'No new specialist observations were shared.',
                documents ? `${documents} new documents were added.` : '',
                'You can open each linked record to read the details.'
            ].filter(Boolean).join(' ');
        }
    };
}

function createAiProvider(options = {}) {
    if (options.aiProvider) {
        return options.aiProvider;
    }

    const name = (options.aiProviderName || process.env.AI_PROVIDER || 'mock').toLowerCase();

    if (name === 'mock') {
        return createMockProvider();
    }

    if (name === 'gemini') {
    return createGeminiProvider({
        apiKey: options.geminiApiKey ?? process.env.GEMINI_API_KEY,
        model: options.geminiModel ?? process.env.GEMINI_MODEL,
        request: options.geminiRequest
    });
}

    return {
        name,
        async generate() {
            throw new Error(`AI provider "${name}" is not configured`);
        }
    };
}

module.exports = { createAiProvider, createMockProvider };