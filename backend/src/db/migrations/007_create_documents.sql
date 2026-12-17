CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY,
    child_id INTEGER NOT NULL,
    uploaded_by INTEGER NOT NULL,
    original_name TEXT NOT NULL CHECK (length(trim(original_name)) > 0),
    mime_type TEXT NOT NULL CHECK (
        mime_type IN ('application/pdf', 'image/jpeg', 'image/png')
    ),
    category TEXT NOT NULL CHECK (
        category IN ('Reports', 'Assessments', 'Health', 'Forms')
    ),
    storage_key TEXT NOT NULL UNIQUE CHECK (length(trim(storage_key)) > 0),
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (child_id) REFERENCES children(id),
    FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_documents_child_id
    ON documents (child_id);