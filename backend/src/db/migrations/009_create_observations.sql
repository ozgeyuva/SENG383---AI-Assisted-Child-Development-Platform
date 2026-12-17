CREATE TABLE IF NOT EXISTS observations (
    id INTEGER PRIMARY KEY,
    child_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    author_type TEXT NOT NULL CHECK (length(trim(author_type)) > 0),
    observation_date TEXT NOT NULL CHECK (date(observation_date) IS observation_date),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    development_area TEXT NOT NULL CHECK (length(trim(development_area)) > 0),
    observation_text TEXT NOT NULL CHECK (length(trim(observation_text)) > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT,

    FOREIGN KEY (child_id) REFERENCES children(id),
    FOREIGN KEY (author_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_observations_child_date
    ON observations (child_id, observation_date);

CREATE INDEX IF NOT EXISTS idx_observations_author_id
    ON observations (author_id);

CREATE TRIGGER IF NOT EXISTS trg_observations_owner_immutable
BEFORE UPDATE OF child_id, author_id, author_type ON observations
WHEN NEW.child_id IS NOT OLD.child_id
    OR NEW.author_id IS NOT OLD.author_id
    OR NEW.author_type IS NOT OLD.author_type
BEGIN
    SELECT RAISE(ABORT, 'Observation owner cannot be changed');
END;

CREATE TRIGGER IF NOT EXISTS trg_observations_touch_updated_at
AFTER UPDATE OF observation_date, title, development_area, observation_text ON observations
WHEN NEW.updated_at IS OLD.updated_at
BEGIN
    UPDATE observations
    SET updated_at = CURRENT_TIMESTAMP
    WHERE id = NEW.id;
END;