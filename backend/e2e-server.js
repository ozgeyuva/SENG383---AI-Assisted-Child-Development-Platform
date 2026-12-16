const { createApp } = require('./src/app');
const { createDatabase } = require('./src/db/database');
const { seedUser, seedChildren } = require('./src/db/seed');

const db = createDatabase(':memory:');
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

const app = createApp(db, { jwtSecret: 'lumi-e2e-test-secret' });

app.listen(3100, '127.0.0.1', () => {
    console.log("E2E API running at http://127.0.0.1:3100");
});