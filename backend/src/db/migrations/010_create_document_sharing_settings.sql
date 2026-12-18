-- Presence of a row means the parent explicitly configured recipient access.
-- Documents without a row retain the all-linked-specialists baseline.
CREATE TABLE IF NOT EXISTS document_sharing_settings (
    document_id INTEGER PRIMARY KEY,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);
