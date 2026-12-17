function getAccessibleDocument(db, documentId, userId) {
  return db.prepare(`
    SELECT documents.*
    FROM documents
    JOIN children ON children.id = documents.child_id
    JOIN users AS account ON account.id = @userId
    WHERE documents.id = @documentId
      AND (
        (
          account.role = 'parent'
          AND children.parent_id = account.id
        )
        OR
        (
          account.role = 'specialist'
          AND EXISTS (
            SELECT 1
            FROM child_specialist_links AS links
            WHERE links.child_id = documents.child_id
              AND links.specialist_id = account.id
          )
          AND (
            documents.uploaded_by = account.id
            OR EXISTS (
              SELECT 1
              FROM document_specialist_permissions AS permissions
              WHERE permissions.document_id = documents.id
                AND permissions.specialist_id = account.id
            )
          )
        )
      )
  `).get({ documentId, userId });
}

module.exports = { getAccessibleDocument };