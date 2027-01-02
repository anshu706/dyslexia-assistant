/**
 * Dyslexia Assistant - Automatic User Progress Sync Client
 * Saves quiz results, cognitive profile, visual settings, flashcards,
 * documents, and reading streaks to the backend database automatically.
 */
(function (root) {
  'use strict';

  const DEBOUNCE_MS = 1200;
  const PERIODIC_MS = 30000;
  let debounceTimer = null;
  let periodicTimer = null;
  let lastSavedPayload = '';

  function readJson(key, fallback) {
    try {
      const raw = root.localStorage?.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function collectProgressSnapshot() {
    const profile = root.DA_Profile?.getProfile
      ? root.DA_Profile.getProfile()
      : readJson('da_cognitive_profile_v1', null);
    const settings = root.DA_SETTINGS || readJson('da_settings', null);
    const stats = readJson('da_stats', null);
    const flashcards = typeof root.DA_getFlashcards === 'function'
      ? root.DA_getFlashcards()
      : readJson('da_flashcards', null);
    const documents = readJson('da_documents', null);
    const quizCompleted =
      root.localStorage?.getItem('da_quiz_completed') === 'true' ||
      Boolean(profile?.quizCompleted);

    const activeBtn = root.document?.querySelector('.sidebar-nav .nav-btn.active');
    const lastView = activeBtn?.getAttribute('data-view') || 'reader';

    return {
      quizCompleted,
      profile,
      settings,
      stats,
      flashcards: Array.isArray(flashcards) ? flashcards : undefined,
      documents: Array.isArray(documents) ? documents : undefined,
      lastView: ['reader', 'writer', 'flashcards'].includes(lastView) ? lastView : 'reader',
    };
  }

  async function syncNow(options = {}) {
    if (typeof root.fetch !== 'function') return false;
    const payload = collectProgressSnapshot();
    const serialized = JSON.stringify(payload);
    if (!options.force && serialized === lastSavedPayload) {
      return true;
    }

    try {
      const res = await root.fetch('/api/progress', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        keepalive: Boolean(options.keepalive),
        body: serialized,
      });
      if (res.ok) {
        lastSavedPayload = serialized;
        const badge = root.document?.getElementById('sync-status-label');
        if (badge) {
          badge.textContent = 'Saved';
          badge.title = `Progress saved at ${new Date().toLocaleTimeString()}`;
        }
        return true;
      }
    } catch {
      const badge = root.document?.getElementById('sync-status-label');
      if (badge) badge.textContent = 'Offline';
    }
    return false;
  }

  function scheduleSync() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      syncNow();
    }, DEBOUNCE_MS);
  }

  async function logout() {
    await syncNow({ force: true, keepalive: true });
    try {
      await root.fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch { /* ignore */ }
    if (root.location) {
      root.location.href = '/login';
    }
  }

  function init() {
    if (typeof root.document === 'undefined') return;

    root.addEventListener('da-profile-updated', scheduleSync);
    root.document.addEventListener('da:settingsChanged', scheduleSync);
    root.addEventListener('add-flashcard', scheduleSync);
    root.document.addEventListener('visibilitychange', () => {
      if (root.document.visibilityState === 'hidden') {
        syncNow({ keepalive: true });
      }
    });
    root.addEventListener('beforeunload', () => {
      syncNow({ keepalive: true });
    });

    const signOutBtn = root.document.getElementById('btn-sign-out');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', logout);
    }

    if (root.DA_USER && root.DA_USER.name) {
      const nameEl = root.document.getElementById('sidebar-user-name');
      if (nameEl) nameEl.textContent = root.DA_USER.name;
    }

    if (!periodicTimer) {
      periodicTimer = setInterval(() => {
        syncNow();
      }, PERIODIC_MS);
    }
  }

  if (typeof root.document !== 'undefined') {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  root.DA_AuthSync = {
    collectProgressSnapshot,
    syncNow,
    scheduleSync,
    logout,
  };
})(typeof window !== 'undefined' ? window : globalThis);
