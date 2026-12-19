const { createHmac, randomInt, randomUUID, randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { linkChildAccount } = require('./childAccounts');

const LIFETIME = 10 * 60 * 1000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createChildLoginCodes(db, { jwtSecret, now = Date.now } = {}) {
  const digest = (purpose, value) => createHmac('sha256', jwtSecret)
    .update(purpose + ':' + value).digest('hex');

  const generate = db.transaction((childId, parentId) => {
    const child = db.prepare('SELECT id FROM children WHERE id = ? AND parent_id = ?')
      .get(childId, parentId);
    if (!child) return null;
    const time = now();
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    db.prepare('UPDATE child_login_codes SET revoked_at = ? WHERE child_id = ? AND used_at IS NULL AND revoked_at IS NULL')
      .run(time, childId);
    db.prepare('INSERT INTO child_login_codes (child_id, code_hash, expires_at) VALUES (?, ?, ?)')
      .run(childId, digest('code', code), time + LIFETIME);
    return { code, expiresAt: new Date(time + LIFETIME).toISOString() };
  });

  const redeem = db.transaction((input, client) => {
    const time = now();
    const clientHash = digest('client', client);
    const attempt = db.prepare('SELECT * FROM child_login_attempts WHERE client_hash = ?').get(clientHash);
    if (attempt?.blocked_until > time) {
      return { status: 429, retryAfter: Math.ceil((attempt.blocked_until - time) / 1000) };
    }
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    const record = /^[A-Z2-9]{8}$/.test(code) ? db.prepare(`
      SELECT codes.id, codes.child_id, children.first_name, children.last_name
      FROM child_login_codes codes JOIN children ON children.id = codes.child_id
      WHERE codes.code_hash = ? AND codes.used_at IS NULL AND codes.revoked_at IS NULL
        AND codes.expires_at > ?
    `).get(digest('code', code), time) : null;
    if (!record) {
      const failures = (attempt?.blocked_until ? 0 : attempt?.failures || 0) + 1;
      const blockedUntil = failures >= 5 ? time + LIFETIME : 0;
      db.prepare(`
        INSERT INTO child_login_attempts (client_hash, failures, blocked_until) VALUES (?, ?, ?)
        ON CONFLICT(client_hash) DO UPDATE SET failures = excluded.failures, blocked_until = excluded.blocked_until
      `).run(clientHash, failures, blockedUntil);
      return { status: blockedUntil ? 429 : 401, retryAfter: blockedUntil ? 600 : undefined };
    }

    let account = db.prepare(`
      SELECT users.id, users.email FROM child_accounts
      JOIN users ON users.id = child_accounts.user_id
      WHERE child_accounts.child_id = ? AND users.role = 'child'
    `).get(record.child_id);
    if (!account) {
      // Internal account identity preserves existing JWT/access middleware. No child email/password is collected.
      const email = 'child-' + randomUUID() + '@accounts.invalid';
      const hash = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);
      const result = db.prepare(`
        INSERT INTO users (first_name, last_name, email, password_hash, role)
        VALUES (?, ?, ?, ?, 'child')
      `).run(record.first_name, record.last_name, email, hash);
      account = { id: Number(result.lastInsertRowid), email };
      linkChildAccount(db, record.child_id, account.id);
    }
    const token = jwt.sign({ role: 'child', childId: record.child_id }, jwtSecret,
      { subject: String(account.id), expiresIn: '1h', algorithm: 'HS256' });
    db.prepare('UPDATE child_login_codes SET used_at = ? WHERE id = ?').run(time, record.id);
    db.prepare('DELETE FROM child_login_attempts WHERE client_hash = ?').run(clientHash);
    return { status: 200, token, user: {
      id: account.id, first_name: record.first_name, last_name: record.last_name,
      email: account.email, role: 'child', childId: record.child_id
    } };
  });
  return {
    generate: (childId, parentId) => generate.immediate(childId, parentId),
    redeem: (code, client) => redeem.immediate(code, client)
  };
}

module.exports = { createChildLoginCodes };

