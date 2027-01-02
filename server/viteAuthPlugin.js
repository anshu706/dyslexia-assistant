/**
 * Vite Dev & Preview Middleware for Auth + Database + Progress Sync
 * Mounts /api/auth/* and /api/progress endpoints using server/db.js & server/authService.js.
 */

import { createDatabase } from './db.js';
import {
  createAuthService,
  parseCookies,
  SESSION_COOKIE_NAME,
  serializeSessionCookie,
  serializeClearSessionCookie,
} from './authService.js';

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) {
      const err = new Error('Request payload too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export function serverAuthAndProgressPlugin(env = {}) {
  const googleClientId =
    env.GOOGLE_CLIENT_ID ||
    env.VITE_GOOGLE_CLIENT_ID ||
    process.env.GOOGLE_CLIENT_ID ||
    process.env.VITE_GOOGLE_CLIENT_ID ||
    '';
  const secureCookies = env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === 'true';

  const db = createDatabase();
  const auth = createAuthService(db, { googleClientId });

  const mount = (server) => {
    server.middlewares.use(async (req, res, next) => {
      const urlPath = (req.url || '').split('?')[0];
      // Redirect legacy static /app.html to the auth-guarded React route /app
      if (urlPath === '/app.html') {
        res.statusCode = 302;
        res.setHeader('Location', '/app');
        res.end();
        return;
      }
      if (!urlPath.startsWith('/api/auth/') && urlPath !== '/api/progress') {
        return next();
      }

      const cookies = parseCookies(req.headers.cookie || '');
      const sessionToken = cookies[SESSION_COOKIE_NAME] || '';

      try {
        if (urlPath === '/api/auth/config' && req.method === 'GET') {
          return sendJson(res, 200, {
            googleClientId,
            googleConfigured: Boolean(googleClientId),
            storageMode: db.mode,
          });
        }

        if (urlPath === '/api/auth/me' && req.method === 'GET') {
          const user = auth.getUserFromToken(sessionToken);
          if (!user) {
            return sendJson(res, 401, { error: 'Not signed in.' });
          }
          const progress = auth.getProgress(user.id);
          return sendJson(res, 200, { user, progress });
        }

        if (urlPath === '/api/auth/signup' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = auth.signup(body);
          return sendJson(
            res,
            201,
            { user: result.user, progress: result.progress, isNewUser: result.isNewUser },
            { 'Set-Cookie': serializeSessionCookie(result.token, { secure: secureCookies }) }
          );
        }

        if (urlPath === '/api/auth/login' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = auth.login(body);
          return sendJson(
            res,
            200,
            { user: result.user, progress: result.progress, isNewUser: result.isNewUser },
            { 'Set-Cookie': serializeSessionCookie(result.token, { secure: secureCookies }) }
          );
        }

        if (urlPath === '/api/auth/google' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await auth.loginWithGoogle(body.credential);
          return sendJson(
            res,
            200,
            { user: result.user, progress: result.progress, isNewUser: result.isNewUser },
            { 'Set-Cookie': serializeSessionCookie(result.token, { secure: secureCookies }) }
          );
        }

        if (urlPath === '/api/auth/logout' && req.method === 'POST') {
          auth.logout(sessionToken);
          return sendJson(
            res,
            200,
            { ok: true },
            { 'Set-Cookie': serializeClearSessionCookie({ secure: secureCookies }) }
          );
        }

        if (urlPath === '/api/progress') {
          const user = auth.getUserFromToken(sessionToken);
          if (!user) {
            return sendJson(res, 401, { error: 'Please sign in to save progress.' });
          }
          if (req.method === 'GET') {
            return sendJson(res, 200, { progress: auth.getProgress(user.id) });
          }
          if (req.method === 'PUT' || req.method === 'POST') {
            const body = await readJsonBody(req);
            const progress = auth.saveProgress(user.id, body);
            return sendJson(res, 200, { progress, savedAt: progress.updatedAt });
          }
        }

        return sendJson(res, 405, { error: 'Method not allowed.' });
      } catch (err) {
        const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
        return sendJson(res, status, { error: err?.message || 'Internal server error.' });
      }
    });
  };

  return {
    name: 'server-auth-and-progress',
    configureServer: mount,
    configurePreviewServer: mount,
  };
}
