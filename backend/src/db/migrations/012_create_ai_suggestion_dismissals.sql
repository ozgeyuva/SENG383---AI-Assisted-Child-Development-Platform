CREATE TABLE IF NOT EXISTS ai_suggestion_dismissals (
    user_id INTEGER NOT NULL,
    child_id INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    suggestion_id TEXT NOT NULL,
    dismissed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (
        user_id,
        child_id,
        week_start,
        suggestion_id
    ),

    FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE,

    FOREIGN KEY (child_id)
        REFERENCES children(id) ON DELETE CASCADE,

    CHECK (
        date(week_start, '+0 days') IS week_start
        AND strftime('%w', week_start) IS '1'
    ),

    CHECK (
        length(trim(suggestion_id)) BETWEEN 1 AND 100
    )
);