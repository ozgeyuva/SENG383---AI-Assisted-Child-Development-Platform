CREATE TABLE IF NOT EXISTS document_specialist_permissions (
    document_id INTEGER NOT NULL,
    specialist_id INTEGER NOT NULL,

    PRIMARY KEY (document_id, specialist_id),

    FOREIGN KEY (document_id)
        REFERENCES documents(id) ON DELETE CASCADE,

    FOREIGN KEY (specialist_id)
        REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_document_permissions_specialist_id
    ON document_specialist_permissions (specialist_id);