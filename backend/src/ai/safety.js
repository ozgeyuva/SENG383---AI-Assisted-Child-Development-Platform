const disclaimer = 'AI-generated summary for informational support only. It is not a diagnosis or treatment advice and should be reviewed by a parent or specialist before any decision is made.';

const blockedPatterns = [
    /\bdiagnos\w*/i,
    /\b(has|have|shows?|suffers? from)\s+(adhd|autism|dyslexia|anxiety|depression|a disorder)\b/i,
    /\b(prescri\w*|medication|medicine|dosage|dose)\b/i,
    /\b(treatment|therapy)\s+(plan|recommendation)\b/i,
    /\byou (must|should) (start|stop|begin|change) (treatment|therapy|medication)\b/i,
    /\b(i|we) have decided\b/i
];

function applyOutputRules(text) {
    const sentences = String(text || '')
        .split(/(?<=[.!?])\s+/)
        .map(sentence => sentence.trim())
        .filter(Boolean);

    const kept = sentences.filter(sentence => !blockedPatterns.some(pattern => pattern.test(sentence)));

    return {
        text: kept.join(' '),
        removed: sentences.length - kept.length
    };
}

module.exports = { applyOutputRules, disclaimer };