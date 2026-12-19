const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('./src/app');
const { createDatabase } = require('./src/db/database');
const { seedUser, seedChildren } = require('./src/db/seed');

const uploadDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'lumi-e2e-uploads-')
);

const db = createDatabase(':memory:');
let cleanedUp = false;

function cleanup() {
    if (cleanedUp) return;
    cleanedUp = true;

    try {
        db.close();
    } finally {
        fs.rmSync(uploadDirectory, {
            recursive: true,
            force: true
        });
    }
}

process.once('exit', cleanup);

seedUser(db);
seedChildren(db);

const child = db.prepare(
    'SELECT id FROM children LIMIT 1'
).get();

const childAccount = db.prepare(`
    INSERT INTO users (
        first_name, last_name, email, password_hash, role
    )
    SELECT 'Deniz', 'Demo', 'child@example.test',
           password_hash, 'child'
    FROM users
    WHERE email = 'parent@example.test'
`).run();

db.prepare(`
    INSERT INTO child_accounts (child_id, user_id)
    VALUES (?, ?)
`).run(child.id, childAccount.lastInsertRowid);

const app = createApp(db, {
    jwtSecret: 'lumi-e2e-test-secret',
    aiProviderName: 'mock',
    uploadDirectory
});

const server = app.listen(3100, '127.0.0.1', () => {
    console.log('E2E API running at http://127.0.0.1:3100');
});

function shutdown() {
    server.close(() => process.exit(0));
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);