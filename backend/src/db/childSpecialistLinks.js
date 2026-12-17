function removeChildSpecialistLink(db, childId, specialistId) {
  const remove = db.transaction(() => {
    db.prepare(`
      DELETE FROM document_specialist_permissions
      WHERE specialist_id = ?
        AND document_id IN (
          SELECT id FROM documents WHERE child_id = ?
        )
    `).run(specialistId, childId);

    const result = db.prepare(`
      DELETE FROM child_specialist_links
      WHERE child_id = ? AND specialist_id = ?
    `).run(childId, specialistId);

    return result.changes === 1;
  });

  return remove();
}

module.exports = { removeChildSpecialistLink };