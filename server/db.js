/**
 * Dyslexia Assistant - Local Persistent Database Layer
 * Stores users, sessions, and per-user reading/quiz/progress data in a
 * durable JSON file (data/dyslexia-db.json) with atomic writes.
 * Follows the schema defined in server/schema.sql (PostgreSQL-ready).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '..', 'data', 'dyslexia-db.json');

function createEmptyState() {
  return {
    version: 1,
    users: {},
    sessions: {},
    progress: {},
  };
}

export function createDatabase(options = {}) {
  const inMemory = Boolean(options.inMemory);
  const dbPath = options.dbPath || process.env.DA_DB_PATH || DEFAULT_DB_PATH;
  let state = createEmptyState();

  function load() {
    if (inMemory) {
      state = createEmptyState();
      return;
    }
    try {
      if (fs.existsSync(dbPath)) {
        const raw = fs.readFileSync(dbPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          state = {
            version: 1,
            users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
            sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
            progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
          };
        }
      }
    } catch {
      state = createEmptyState();
    }
  }

  function save() {
    if (inMemory) return;
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
  }

  load();

  function pruneExpiredSessions() {
    const now = Date.now();
    let changed = false;
    for (const [tokenHash, session] of Object.entries(state.sessions)) {
      if (!session || session.expiresAt <= now) {
        delete state.sessions[tokenHash];
        changed = true;
      }
    }
    if (changed) save();
  }

  return {
    mode: inMemory ? 'memory' : 'file',
    dbPath: inMemory ? null : dbPath,

    findUserByEmail(email) {
      const normalized = String(email || '').trim().toLowerCase();
      return Object.values(state.users).find((u) => u.email === normalized) || null;
    },

    findUserByGoogleSub(sub) {
      if (!sub) return null;
      return Object.values(state.users).find((u) => u.googleSub === sub) || null;
    },

    findUserById(id) {
      return state.users[id] || null;
    },

    createUser(user) {
      state.users[user.id] = { ...user };
      save();
      return { ...user };
    },

    updateUser(id, patch) {
      const existing = state.users[id];
      if (!existing) return null;
      const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      state.users[id] = updated;
      save();
      return { ...updated };
    },

    createSession(tokenHash, userId, expiresAt) {
      pruneExpiredSessions();
      state.sessions[tokenHash] = {
        userId,
        expiresAt,
        createdAt: Date.now(),
      };
      save();
    },

    getSession(tokenHash) {
      const session = state.sessions[tokenHash];
      if (!session) return null;
      if (session.expiresAt <= Date.now()) {
        delete state.sessions[tokenHash];
        save();
        return null;
      }
      return { ...session };
    },

    deleteSession(tokenHash) {
      if (state.sessions[tokenHash]) {
        delete state.sessions[tokenHash];
        save();
      }
    },

    getProgress(userId) {
      const existing = state.progress[userId];
      if (!existing) {
        return {
          userId,
          quizCompleted: false,
          profile: null,
          settings: null,
          stats: null,
          flashcards: null,
          documents: null,
          lastView: 'reader',
          updatedAt: null,
        };
      }
      return JSON.parse(JSON.stringify(existing));
    },

    saveProgress(userId, patch) {
      const current = this.getProgress(userId);
      const next = {
        ...current,
        userId,
        quizCompleted:
          typeof patch.quizCompleted === 'boolean'
            ? patch.quizCompleted
            : current.quizCompleted,
        profile: patch.profile !== undefined ? patch.profile : current.profile,
        settings: patch.settings !== undefined ? patch.settings : current.settings,
        stats: patch.stats !== undefined ? patch.stats : current.stats,
        flashcards: Array.isArray(patch.flashcards) ? patch.flashcards : current.flashcards,
        documents: Array.isArray(patch.documents) ? patch.documents : current.documents,
        lastView:
          typeof patch.lastView === 'string' && ['reader', 'writer', 'flashcards'].includes(patch.lastView)
            ? patch.lastView
            : current.lastView,
        updatedAt: new Date().toISOString(),
      };
      state.progress[userId] = next;
      save();
      return JSON.parse(JSON.stringify(next));
    },
  };
}
