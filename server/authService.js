/**
 * Dyslexia Assistant - Secure Auth Service (ADR 002 & ADR 004)
 * - Password hashing: crypto.scryptSync with unique 16-byte random salt
 * - Verification: crypto.timingSafeEqual + dummy hash anti-enumeration
 * - Sessions: 32-byte random token, stored hashed server-side, HttpOnly cookie
 * - Google Auth: verifies ID tokens server-side against Google's tokeninfo API
 */

import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'da_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS).toString('hex');
  return { salt, passwordHash: `scrypt$${hash}` };
}

export function verifyPassword(password, salt, storedPasswordHash) {
  if (!salt || !storedPasswordHash || typeof storedPasswordHash !== 'string') {
    return false;
  }
  const storedHex = storedPasswordHash.startsWith('scrypt$')
    ? storedPasswordHash.slice('scrypt$'.length)
    : storedPasswordHash;
  const computed = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  const stored = Buffer.from(storedHex, 'hex');
  if (computed.length !== stored.length) return false;
  return crypto.timingSafeEqual(computed, stored);
}

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function sanitizePublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name || '',
    email: user.email,
    authProvider: user.authProvider || 'local',
    avatarUrl: user.avatarUrl || '',
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function serializeSessionCookie(token, { secure = false, maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000) } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function serializeClearSessionCookie({ secure = false } = {}) {
  return serializeSessionCookie('', { secure, maxAgeSeconds: 0 });
}

export function createAuthService(db, options = {}) {
  const googleClientId = options.googleClientId || '';
  const verifyGoogleTokenFn = options.verifyGoogleToken || defaultVerifyGoogleIdToken;

  async function defaultVerifyGoogleIdToken(idToken) {
    if (!googleClientId) {
      const err = new Error('Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to your .env file.');
      err.statusCode = 503;
      throw err;
    }
    const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (!resp.ok) {
      const err = new Error('Invalid or expired Google credential.');
      err.statusCode = 401;
      throw err;
    }
    const data = await resp.json();
    if (data.aud !== googleClientId) {
      const err = new Error('Google token audience mismatch.');
      err.statusCode = 401;
      throw err;
    }
    if (data.email_verified !== 'true' && data.email_verified !== true) {
      const err = new Error('Google email address is not verified.');
      err.statusCode = 401;
      throw err;
    }
    return {
      sub: String(data.sub || ''),
      email: String(data.email || '').trim().toLowerCase(),
      name: String(data.name || data.given_name || ''),
      picture: String(data.picture || ''),
      emailVerified: true,
    };
  }

  function issueSession(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(token);
    db.createSession(tokenHash, userId, Date.now() + SESSION_TTL_MS);
    return token;
  }

  function signup({ name, email, password }) {
    const cleanName = String(name || '').trim().slice(0, 80);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      const err = new Error('Please enter a valid email address.');
      err.statusCode = 400;
      throw err;
    }
    if (cleanPassword.length < 8) {
      const err = new Error('Password must be at least 8 characters long.');
      err.statusCode = 400;
      throw err;
    }
    if (db.findUserByEmail(cleanEmail)) {
      const err = new Error('An account with this email already exists. Please sign in instead.');
      err.statusCode = 409;
      throw err;
    }

    const { salt, passwordHash } = hashPassword(cleanPassword);
    const now = new Date().toISOString();
    const user = db.createUser({
      id: `usr_${crypto.randomUUID()}`,
      name: cleanName || cleanEmail.split('@')[0],
      email: cleanEmail,
      passwordHash,
      salt,
      authProvider: 'local',
      googleSub: null,
      avatarUrl: '',
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    });

    const token = issueSession(user.id);
    const progress = db.getProgress(user.id);
    return {
      token,
      user: sanitizePublicUser(user),
      progress,
      isNewUser: true,
    };
  }

  function login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      const err = new Error('Email and password are required.');
      err.statusCode = 400;
      throw err;
    }

    const user = db.findUserByEmail(cleanEmail);
    if (!user || !user.passwordHash) {
      // Anti-enumeration dummy hash calculation
      const dummySalt = crypto.randomBytes(16).toString('hex');
      crypto.scryptSync(cleanPassword, dummySalt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
      const err = new Error('Invalid email or password.');
      err.statusCode = 401;
      throw err;
    }

    if (!verifyPassword(cleanPassword, user.salt, user.passwordHash)) {
      const err = new Error('Invalid email or password.');
      err.statusCode = 401;
      throw err;
    }

    const updated = db.updateUser(user.id, { lastLoginAt: new Date().toISOString() });
    const token = issueSession(user.id);
    const progress = db.getProgress(user.id);
    return {
      token,
      user: sanitizePublicUser(updated),
      progress,
      isNewUser: false,
    };
  }

  async function loginWithGoogle(idToken) {
    if (!idToken || typeof idToken !== 'string') {
      const err = new Error('Missing Google credential token.');
      err.statusCode = 400;
      throw err;
    }
    const payload = await verifyGoogleTokenFn(idToken);
    if (!payload || !payload.email) {
      const err = new Error('Unable to verify Google account.');
      err.statusCode = 401;
      throw err;
    }

    let user = db.findUserByGoogleSub(payload.sub) || db.findUserByEmail(payload.email);
    let isNewUser = false;
    const now = new Date().toISOString();

    if (!user) {
      isNewUser = true;
      user = db.createUser({
        id: `usr_${crypto.randomUUID()}`,
        name: payload.name || payload.email.split('@')[0],
        email: payload.email,
        passwordHash: null,
        salt: null,
        authProvider: 'google',
        googleSub: payload.sub,
        avatarUrl: payload.picture || '',
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      });
    } else {
      user = db.updateUser(user.id, {
        googleSub: user.googleSub || payload.sub,
        avatarUrl: payload.picture || user.avatarUrl || '',
        emailVerified: true,
        lastLoginAt: now,
      });
    }

    const token = issueSession(user.id);
    const progress = db.getProgress(user.id);
    return {
      token,
      user: sanitizePublicUser(user),
      progress,
      isNewUser,
    };
  }

  function getUserFromToken(token) {
    if (!token) return null;
    const session = db.getSession(hashSessionToken(token));
    if (!session) return null;
    const user = db.findUserById(session.userId);
    return user ? sanitizePublicUser(user) : null;
  }

  function logout(token) {
    if (!token) return;
    db.deleteSession(hashSessionToken(token));
  }

  function getProgress(userId) {
    return db.getProgress(userId);
  }

  function saveProgress(userId, patch) {
    if (!patch || typeof patch !== 'object') {
      const err = new Error('Invalid progress payload.');
      err.statusCode = 400;
      throw err;
    }
    return db.saveProgress(userId, patch);
  }

  return {
    signup,
    login,
    loginWithGoogle,
    getUserFromToken,
    logout,
    getProgress,
    saveProgress,
    googleClientId,
  };
}
