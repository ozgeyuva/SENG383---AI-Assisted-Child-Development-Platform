CREATE TABLE IF NOT EXISTS ai_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
    audience TEXT NOT NULL CHECK (audience IN ('parent', 'specialist')),
    week_start TEXT NOT NULL CHECK (
        date(week_start, '+0 days') IS week_start
        AND strftime('%w', week_start) IS '1'
    ),
    summary_text TEXT NOT NULL CHECK (length(trim(summary_text)) > 0),
    sources_json TEXT NOT NULL CHECK (
        json_valid(sources_json) AND json_type(sources_json) = 'array'
    ),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (id, user_id)
);

CREATE TABLE IF NOT EXISTS ai_feedback (
    summary_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating TEXT NOT NULL CHECK (rating IN ('helpful', 'incorrect')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (summary_id, user_id),
    FOREIGN KEY (summary_id, user_id)
        REFERENCES ai_summaries(id, user_id) ON DELETE CASCADE
);
