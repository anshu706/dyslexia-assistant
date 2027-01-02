import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../server/db.js';
import {
  createAuthService,
  hashPassword,
  verifyPassword,
  parseCookies,
  serializeSessionCookie,
} from '../server/authService.js';

test('Password hashing uses unique random salts and never stores plaintext', () => {
  const first = hashPassword('CorrectHorse99!');
  const second = hashPassword('CorrectHorse99!');

  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.passwordHash, second.passwordHash);
  assert.ok(!first.passwordHash.includes('CorrectHorse99!'));
  assert.equal(verifyPassword('CorrectHorse99!', first.salt, first.passwordHash), true);
  assert.equal(verifyPassword('WrongPassword', first.salt, first.passwordHash), false);
});

test('Signup, duplicate rejection, login, session validation, and logout', () => {
  const db = createDatabase({ inMemory: true });
  const auth = createAuthService(db);

  const created = auth.signup({
    name: 'Aman Verma',
    email: 'Aman@Example.com',
    password: 'StrongPassword123',
  });
  assert.equal(created.isNewUser, true);
  assert.equal(created.user.email, 'aman@example.com');
  assert.equal(created.user.name, 'Aman Verma');
  assert.equal(created.user.passwordHash, undefined);
  assert.ok(created.token.length >= 64);

  assert.throws(
    () => auth.signup({ name: 'Dup', email: 'aman@example.com', password: 'StrongPassword123' }),
    (err) => err.statusCode === 409
  );

  const fetched = auth.getUserFromToken(created.token);
  assert.equal(fetched.email, 'aman@example.com');

  assert.throws(
    () => auth.login({ email: 'aman@example.com', password: 'WrongPassword' }),
    (err) => err.statusCode === 401
  );

  const loggedIn = auth.login({ email: 'aman@example.com', password: 'StrongPassword123' });
  assert.equal(loggedIn.isNewUser, false);
  assert.equal(loggedIn.user.id, created.user.id);

  auth.logout(created.token);
  assert.equal(auth.getUserFromToken(created.token), null);
});

test('User progress persists to disk across database reloads', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'da-db-test-'));
  const dbPath = path.join(tmpDir, 'test-db.json');

  try {
    const db1 = createDatabase({ dbPath });
    const auth1 = createAuthService(db1);
    const { user } = auth1.signup({
      name: 'Reader One',
      email: 'reader1@example.com',
      password: 'Password123!',
    });

    auth1.saveProgress(user.id, {
      quizCompleted: true,
      profile: { visualPreferences: { fontFamily: 'Lexend', tintOverlay: 'mint' } },
      settings: { fontFamily: 'Lexend', tintOverlay: 'mint' },
      lastView: 'writer',
    });

    // Simulate server restart by opening a fresh database instance
    const db2 = createDatabase({ dbPath });
    const loaded = db2.getProgress(user.id);
    assert.equal(loaded.quizCompleted, true);
    assert.equal(loaded.profile.visualPreferences.fontFamily, 'Lexend');
    assert.equal(loaded.profile.visualPreferences.tintOverlay, 'mint');
    assert.equal(loaded.lastView, 'writer');
    assert.ok(loaded.updatedAt);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Google OAuth verification creates new users and logs in returning users', async () => {
  const db = createDatabase({ inMemory: true });
  const auth = createAuthService(db, {
    googleClientId: 'mock-client-id.apps.googleusercontent.com',
    verifyGoogleToken: async (token) => {
      if (token !== 'valid-google-token') {
        const err = new Error('Invalid token');
        err.statusCode = 401;
        throw err;
      }
      return {
        sub: 'google-sub-123',
        email: 'verified@gmail.com',
        name: 'Verified Reader',
        picture: 'https://example.com/avatar.png',
        emailVerified: true,
      };
    },
  });

  const first = await auth.loginWithGoogle('valid-google-token');
  assert.equal(first.isNewUser, true);
  assert.equal(first.user.authProvider, 'google');
  assert.equal(first.user.emailVerified, true);

  const second = await auth.loginWithGoogle('valid-google-token');
  assert.equal(second.isNewUser, false);
  assert.equal(second.user.id, first.user.id);

  await assert.rejects(
    () => auth.loginWithGoogle('bad-token'),
    (err) => err.statusCode === 401
  );
});

test('Google OAuth returns 503 when GOOGLE_CLIENT_ID is not configured', async () => {
  const db = createDatabase({ inMemory: true });
  const auth = createAuthService(db, { googleClientId: '' });

  await assert.rejects(
    () => auth.loginWithGoogle('some-token'),
    (err) => err.statusCode === 503
  );
});

test('Cookie serialization and parsing work cleanly', () => {
  const cookie = serializeSessionCookie('abc123', { secure: true });
  assert.match(cookie, /da_session=abc123/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  const parsed = parseCookies('foo=bar; da_session=abc123');
  assert.equal(parsed.da_session, 'abc123');
});
