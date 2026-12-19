// Reused by individual file access and document-list queries.
// Values remain bound parameters; this SQL contains no request interpolation.
const DOCUMENT_ACCESS_CONDITION = `
  (
    (
      account.role = 'parent'
      AND children.parent_id = account.id
    )
    OR
    (
      account.role = 'specialist'
      AND EXISTS (
        SELECT 1 FROM child_specialist_links AS links
        WHERE links.child_id = documents.child_id
          AND links.specialist_id = account.id
      )
      AND (
        NOT EXISTS (
          SELECT 1 FROM document_sharing_settings AS settings
          WHERE settings.document_id = documents.id
        )
        OR documents.uploaded_by = account.id
        OR EXISTS (
          SELECT 1 FROM document_specialist_permissions AS permissions
          WHERE permissions.document_id = documents.id
            AND permissions.specialist_id = account.id
        )
      )
    )
  )
`;

function getAccessibleDocument(db, documentId, userId) {
  return db.prepare(`
    SELECT documents.*
    FROM documents
    JOIN children ON children.id = documents.child_id
    JOIN users AS account ON account.id = @userId
    WHERE documents.id = @documentId
      AND ${DOCUMENT_ACCESS_CONDITION}
  `).get({ documentId, userId });
}

module.exports = { getAccessibleDocument, DOCUMENT_ACCESS_CONDITION };
