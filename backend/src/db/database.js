const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

function createDatabase(filename = ':memory:') {
  const db = new Database(filename);

  try {
    db.pragma('foreign_keys = ON');

    const migrations = [
      '001_create_users.sql',
      '002_create_children.sql',
      '003_create_tasks.sql',
      '004_create_child_accounts.sql',
      '005_create_child_specialist_links.sql',
      '006_create_events.sql',
      '007_create_documents.sql',
      '008_create_document_specialist_permissions.sql',
      '009_create_observations.sql',
      '010_create_document_sharing_settings.sql',
      '011_create_child_login_codes.sql',
      '012_create_ai_suggestion_dismissals.sql',
      '013_create_ai_feedback.sql'
    ];

    db.transaction(() => {
      for (const migration of migrations) {
        const migrationPath = path.join(__dirname, 'migrations', migration);
        const sql = fs.readFileSync(migrationPath, 'utf8');
        db.exec(sql);
      }
    })();

    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = { createDatabase };
