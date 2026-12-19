const { templates } = require('./prompts');

function createGeminiProvider({ apiKey, model, request = fetch }) {
    return {
        name: 'gemini',

        async generate({ role, records, suggestions = [], signal }) {
            if (!apiKey || !/^gemini-[a-zA-Z0-9.-]+$/.test(model || '')) {
                throw new Error('Missing Gemini configuration');
            }

            const counts = {
                task: 0,
                event: 0,
                observation: 0,
                document: 0,
                completed: 0
            };

            for (const record of records) {
                counts[record.type]++;

                if (record.type === 'task' && record.status === 'Completed') {
                    counts.completed++;
                }
            }

            const facts = {};

            if (counts.task) {
                facts.tasks = role === 'parent'
                    ? `The child completed ${counts.completed} of ${counts.task} tasks this week.`
                    : `Task completion: ${counts.completed} of ${counts.task} tasks completed.`;
            }

            if (counts.event) {
                facts.events = `Scheduled activities this week: ${counts.event}.`;
            }

            if (counts.observation) {
                facts.observations = `Specialist observations recorded: ${counts.observation}.`;
            }

            if (counts.document) {
                facts.documents = `New accessible documents: ${counts.document}.`;
            }

            const template = templates[role];

            const prompt = [
                'Compose a short extractive weekly summary for ' + template.audience + '.',
                ...template.instructions,
                'Use only the supplied facts.',
                'Prioritize the most relevant facts for this audience.',
                'Return JSON only: {"facts":["fact_key"],"suggestions":["card_id"]}.',
                'Choose one to four fact keys.',
                'Select up to three relevant optional cards from the supplied list.',
                'Do not diagnose, prescribe or make decisions.',
                'A person will review the result.',
                JSON.stringify({ facts, cards: suggestions })
            ].join('\n');

            const response = await request(
                'https://generativelanguage.googleapis.com/v1beta/models/' +
                model + ':generateContent',
                {
                    method: 'POST',
                    signal,
                    redirect: 'error',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': apiKey
                    },
                    body: JSON.stringify({
                        contents: [
                            {
                                role: 'user',
                                parts: [{ text: prompt }]
                            }
                        ],
                        generationConfig: {
    responseMimeType: 'application/json',
    temperature: 0,
    responseJsonSchema: {
        type: 'object',
        properties: {
            facts: {
                type: 'array',
                items: {
                    type: 'string',
                    enum: Object.keys(facts)
                },
                minItems: 1,
                maxItems: Object.keys(facts).length
            },
            suggestions: {
                type: 'array',
                items: {
                    type: 'string'
                },
                maxItems: 3
            }
        },
        required: ['facts', 'suggestions']
    }
}
                    })
                }
            );

            if (!response.ok) {
                throw new Error('Provider unavailable');
            }

            const candidate = (await response.json()).candidates?.[0];

            if (candidate?.finishReason !== 'STOP') {
                throw new Error('Incomplete summary');
            }

            const result = JSON.parse(
                candidate.content.parts.map(part => part.text).join('')
            );

            if (
                !Array.isArray(result?.facts) ||
                !result.facts.length ||
                !result.facts.every(
                    key => typeof key === 'string' && Object.hasOwn(facts, key)
                )
            ) {
                throw new Error('Invalid summary');
            }

            const selected = new Set(
                Array.isArray(result.suggestions) ? result.suggestions : []
            );

            return {
                text: [...new Set(result.facts)]
                    .map(key => facts[key])
                    .join(' '),
                suggestions: suggestions
                    .filter(card => selected.has(card.id))
                    .slice(0, 3)
            };
        }
    };
}

module.exports = { createGeminiProvider };