/**
 * Dyslexia Assistant - Unified Cognitive Profile & Adaptation Engine
 * Central local-first intelligence coordinating Reader, Writer, Flashcards,
 * Quiz, Speak & Verify, and Lexi AI without any paid APIs.
 */

(function (root) {
    'use strict';

    const STORAGE_KEY = 'da_cognitive_profile_v1';
    const SETTINGS_KEY = 'da_settings';
    const MAX_MISSED_WORDS = 40;
    const MAX_CONFUSION_KEYS = 30;
    const MAX_WRITING_PATTERNS = 25;

    const ALLOWED_FONTS = new Set(['OpenDyslexic', 'Lexend', 'Comic', 'Ransom', 'System']);
    const ALLOWED_FONT_SIZES = new Set(['16px', '18px', '20px', '24px', '28px']);
    const ALLOWED_LINE_HEIGHTS = new Set(['1.4', '1.6', '1.8', '2.0', '2.4']);
    const ALLOWED_TINTS = new Set([
        'none', 'cream', 'sage', 'mint', 'blue', 'lavender', 'peach', 'rose', 'amber', 'dark'
    ]);

    const CONFUSION_FLASHCARD_TEMPLATES = {
        'b/d': {
            front: 'b vs d',
            back: '"b" has a belly in front (like bat -> ball). "d" has a diaper behind (like dog -> door).'
        },
        'p/q': {
            front: 'p vs q',
            back: '"p" points right (like pencil). "q" points left with a tail (like queen).'
        },
        'm/w': {
            front: 'm vs w',
            back: '"m" has mountains pointing up (moon). "w" has waves pointing down (water).'
        },
        'u/n': {
            front: 'u vs n',
            back: '"u" is an open cup facing up (umbrella). "n" is an arch facing down (nest).'
        },
        'was/saw': {
            front: 'was vs saw',
            back: '"was" starts with W (past: I was there). "saw" starts with S (eyes: I saw it).'
        }
    };

    function createDefaultProfile() {
        return {
            version: 1,
            letterConfusions: {
                'b/d': 0,
                'p/q': 0,
                'm/w': 0,
                'u/n': 0,
                'was/saw': 0
            },
            visualPreferences: {
                fontFamily: 'OpenDyslexic',
                fontSize: '20px',
                lineHeight: '2.0',
                letterSpacing: true,
                tintOverlay: 'cream',
                bionicReading: false,
                syllables: false
            },
            readingMetrics: {
                sessionsCount: 0,
                totalWordsRead: 0,
                averageWpm: 0,
                averageAccuracy: 0,
                missedWords: []
            },
            writingMetrics: {
                dictationCount: 0,
                phoneticPatterns: []
            },
            quizCompleted: false,
            quizCompletedAt: null,
            quizSummary: '',
            updatedAt: Date.now()
        };
    }

    function sanitizeToken(value, maxLen = 40) {
        if (typeof value !== 'string') return '';
        return value.trim().toLowerCase().replace(/[<>"'`]/g, '').slice(0, maxLen);
    }

    function sanitizeProfile(raw) {
        const base = createDefaultProfile();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return base;
        }

        // Sanitize letterConfusions
        if (raw.letterConfusions && typeof raw.letterConfusions === 'object' && !Array.isArray(raw.letterConfusions)) {
            const cleaned = { ...base.letterConfusions };
            const entries = Object.entries(raw.letterConfusions).slice(0, MAX_CONFUSION_KEYS);
            for (const [k, v] of entries) {
                const key = sanitizeToken(k, 24);
                const num = Number(v);
                if (key && Number.isFinite(num) && num >= 0) {
                    cleaned[key] = Math.min(Math.round(num), 9999);
                }
            }
            base.letterConfusions = cleaned;
        }

        // Sanitize visualPreferences
        if (raw.visualPreferences && typeof raw.visualPreferences === 'object') {
            const vp = raw.visualPreferences;
            if (ALLOWED_FONTS.has(vp.fontFamily)) base.visualPreferences.fontFamily = vp.fontFamily;
            if (ALLOWED_FONT_SIZES.has(vp.fontSize)) base.visualPreferences.fontSize = vp.fontSize;
            if (ALLOWED_LINE_HEIGHTS.has(String(vp.lineHeight))) base.visualPreferences.lineHeight = String(vp.lineHeight);
            if (typeof vp.letterSpacing === 'boolean') base.visualPreferences.letterSpacing = vp.letterSpacing;
            if (ALLOWED_TINTS.has(vp.tintOverlay)) base.visualPreferences.tintOverlay = vp.tintOverlay;
            if (typeof vp.bionicReading === 'boolean') base.visualPreferences.bionicReading = vp.bionicReading;
            if (typeof vp.syllables === 'boolean') base.visualPreferences.syllables = vp.syllables;
        }

        // Sanitize readingMetrics
        if (raw.readingMetrics && typeof raw.readingMetrics === 'object') {
            const rm = raw.readingMetrics;
            if (Number.isFinite(Number(rm.sessionsCount)) && Number(rm.sessionsCount) >= 0) {
                base.readingMetrics.sessionsCount = Math.round(Number(rm.sessionsCount));
            }
            if (Number.isFinite(Number(rm.totalWordsRead)) && Number(rm.totalWordsRead) >= 0) {
                base.readingMetrics.totalWordsRead = Math.round(Number(rm.totalWordsRead));
            }
            if (Number.isFinite(Number(rm.averageWpm)) && Number(rm.averageWpm) >= 0) {
                base.readingMetrics.averageWpm = Math.min(Math.round(Number(rm.averageWpm)), 500);
            }
            if (Number.isFinite(Number(rm.averageAccuracy)) && Number(rm.averageAccuracy) >= 0) {
                base.readingMetrics.averageAccuracy = Math.min(Math.round(Number(rm.averageAccuracy)), 100);
            }
            if (Array.isArray(rm.missedWords)) {
                const seen = new Set();
                for (const w of rm.missedWords) {
                    const clean = sanitizeToken(w, 32);
                    if (clean && !seen.has(clean)) {
                        seen.add(clean);
                        base.readingMetrics.missedWords.push(clean);
                        if (base.readingMetrics.missedWords.length >= MAX_MISSED_WORDS) break;
                    }
                }
            }
        }

        // Sanitize writingMetrics
        if (raw.writingMetrics && typeof raw.writingMetrics === 'object') {
            const wm = raw.writingMetrics;
            if (Number.isFinite(Number(wm.dictationCount)) && Number(wm.dictationCount) >= 0) {
                base.writingMetrics.dictationCount = Math.round(Number(wm.dictationCount));
            }
            if (Array.isArray(wm.phoneticPatterns)) {
                const seen = new Set();
                for (const p of wm.phoneticPatterns) {
                    const clean = sanitizeToken(p, 40);
                    if (clean && !seen.has(clean)) {
                        seen.add(clean);
                        base.writingMetrics.phoneticPatterns.push(clean);
                        if (base.writingMetrics.phoneticPatterns.length >= MAX_WRITING_PATTERNS) break;
                    }
                }
            }
        }

        base.quizCompleted = Boolean(raw.quizCompleted);
        base.quizCompletedAt = Number.isFinite(Number(raw.quizCompletedAt)) ? Number(raw.quizCompletedAt) : null;
        base.quizSummary = typeof raw.quizSummary === 'string' ? raw.quizSummary.slice(0, 300) : '';
        base.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now();

        return base;
    }

    function readStorage(key) {
        try {
            if (root.DA_Security?.safeStorage) {
                return root.DA_Security.safeStorage.getParsed(key, null);
            }
            const raw = root.localStorage?.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function writeStorage(key, value) {
        try {
            if (root.DA_Security?.safeStorage) {
                root.DA_Security.safeStorage.setItem(key, value);
            } else if (root.localStorage) {
                root.localStorage.setItem(key, JSON.stringify(value));
            }
            return true;
        } catch {
            return false;
        }
    }

    let cachedProfile = sanitizeProfile(readStorage(STORAGE_KEY));

    function persist() {
        cachedProfile.updatedAt = Date.now();
        writeStorage(STORAGE_KEY, cachedProfile);
        if (typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
            root.dispatchEvent(new root.CustomEvent('da-profile-updated', { detail: getProfile() }));
        }
    }

    function getProfile() {
        return JSON.parse(JSON.stringify(cachedProfile));
    }

    function updateProfile(patch) {
        if (!patch || typeof patch !== 'object') return getProfile();
        const merged = {
            ...cachedProfile,
            ...patch,
            letterConfusions: {
                ...cachedProfile.letterConfusions,
                ...(patch.letterConfusions && typeof patch.letterConfusions === 'object' ? patch.letterConfusions : {})
            },
            visualPreferences: {
                ...cachedProfile.visualPreferences,
                ...(patch.visualPreferences && typeof patch.visualPreferences === 'object' ? patch.visualPreferences : {})
            },
            readingMetrics: {
                ...cachedProfile.readingMetrics,
                ...(patch.readingMetrics && typeof patch.readingMetrics === 'object' ? patch.readingMetrics : {})
            },
            writingMetrics: {
                ...cachedProfile.writingMetrics,
                ...(patch.writingMetrics && typeof patch.writingMetrics === 'object' ? patch.writingMetrics : {})
            }
        };
        cachedProfile = sanitizeProfile(merged);
        persist();
        return getProfile();
    }

    function recordConfusion(pairOrWord, weight = 1) {
        const key = sanitizeToken(pairOrWord, 24);
        const delta = Number(weight);
        if (!key || !Number.isFinite(delta) || delta <= 0) return getProfile();
        const current = cachedProfile.letterConfusions[key] || 0;
        cachedProfile.letterConfusions[key] = Math.min(current + Math.round(delta), 9999);
        cachedProfile = sanitizeProfile(cachedProfile);
        persist();
        return getProfile();
    }

    function recordReadingSession(session) {
        if (!session || typeof session !== 'object') return getProfile();
        const rm = cachedProfile.readingMetrics;
        const prevCount = rm.sessionsCount;
        const nextCount = prevCount + 1;

        const wpm = Number(session.wpm);
        if (Number.isFinite(wpm) && wpm > 0) {
            rm.averageWpm = prevCount === 0
                ? Math.round(wpm)
                : Math.round(((rm.averageWpm * prevCount) + wpm) / nextCount);
        }

        const acc = Number(session.accuracy);
        if (Number.isFinite(acc) && acc >= 0 && acc <= 100) {
            rm.averageAccuracy = prevCount === 0
                ? Math.round(acc)
                : Math.round(((rm.averageAccuracy * prevCount) + acc) / nextCount);
        }

        const wordsRead = Number(session.wordsRead);
        if (Number.isFinite(wordsRead) && wordsRead > 0) {
            rm.totalWordsRead += Math.round(wordsRead);
        }

        if (Array.isArray(session.missedWords)) {
            for (const w of session.missedWords) {
                const clean = sanitizeToken(w, 32);
                if (clean && !rm.missedWords.includes(clean)) {
                    rm.missedWords.unshift(clean);
                }
            }
            rm.missedWords = rm.missedWords.slice(0, MAX_MISSED_WORDS);
        }

        rm.sessionsCount = nextCount;
        cachedProfile = sanitizeProfile(cachedProfile);
        persist();
        return getProfile();
    }

    function recordWritingPattern(pattern) {
        const clean = sanitizeToken(pattern, 40);
        if (!clean) return getProfile();
        const list = cachedProfile.writingMetrics.phoneticPatterns;
        if (!list.includes(clean)) {
            list.unshift(clean);
            cachedProfile.writingMetrics.phoneticPatterns = list.slice(0, MAX_WRITING_PATTERNS);
        }
        persist();
        return getProfile();
    }

    function getTopConfusions(limit = 5) {
        return Object.entries(cachedProfile.letterConfusions)
            .filter(([, count]) => count > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([pair, count]) => ({ pair, count }));
    }

    function getRecommendedSettings() {
        const vp = { ...cachedProfile.visualPreferences };
        const confusions = cachedProfile.letterConfusions;
        const hasMirrorConfusion = (confusions['b/d'] || 0) >= 2 || (confusions['p/q'] || 0) >= 2;

        if (hasMirrorConfusion && vp.fontFamily === 'System') {
            vp.fontFamily = 'OpenDyslexic';
            vp.letterSpacing = true;
        }
        if (cachedProfile.readingMetrics.averageWpm > 0 && cachedProfile.readingMetrics.averageWpm < 90) {
            vp.bionicReading = true;
        }
        if (cachedProfile.readingMetrics.missedWords.length >= 3) {
            vp.syllables = true;
        }
        return vp;
    }

    function seedTargetedFlashcards() {
        if (typeof root.dispatchEvent !== 'function' || typeof root.CustomEvent !== 'function') return 0;
        const existingCards = typeof root.DA_getFlashcards === 'function' ? root.DA_getFlashcards() : [];
        const existingFronts = new Set((existingCards || []).map(c => String(c.front || '').toLowerCase()));
        let added = 0;

        for (const { pair } of getTopConfusions(3)) {
            const tpl = CONFUSION_FLASHCARD_TEMPLATES[pair];
            if (tpl && !existingFronts.has(tpl.front.toLowerCase())) {
                root.dispatchEvent(new root.CustomEvent('add-flashcard', { detail: tpl }));
                existingFronts.add(tpl.front.toLowerCase());
                added++;
            }
        }

        for (const word of cachedProfile.readingMetrics.missedWords.slice(0, 3)) {
            if (!existingFronts.has(word.toLowerCase())) {
                root.dispatchEvent(new root.CustomEvent('add-flashcard', {
                    detail: {
                        front: word,
                        back: `Practice reading and spelling "${word}" slowly by syllables.`
                    }
                }));
                existingFronts.add(word.toLowerCase());
                added++;
            }
        }

        return added;
    }

    function applyAdaptationsToWorkspace(options = {}) {
        const recommended = getRecommendedSettings();
        const existingSettings = readStorage(SETTINGS_KEY) || {};
        const nextSettings = {
            ...existingSettings,
            fontFamily: recommended.fontFamily,
            fontSize: recommended.fontSize,
            lineHeight: recommended.lineHeight,
            letterSpacing: recommended.letterSpacing,
            tintOverlay: recommended.tintOverlay,
            bionicReading: recommended.bionicReading,
            syllables: recommended.syllables
        };
        writeStorage(SETTINGS_KEY, nextSettings);

        // Apply directly to active DOM elements if running in browser
        if (typeof root.document !== 'undefined') {
            const doc = root.document;
            const readerContent = doc.getElementById('reader-content');
            const writerEditor = doc.getElementById('writer-editor');
            const fontMap = {
                OpenDyslexic: "'OpenDyslexic', Arial, sans-serif",
                Lexend: "'Lexend', sans-serif",
                Comic: "'Comic Sans MS', 'Comic Sans', cursive",
                Ransom: "'Ransom Note', 'OpenDyslexic', sans-serif",
                System: 'system-ui, -apple-system, sans-serif'
            };
            const chosenFont = fontMap[recommended.fontFamily] || fontMap.OpenDyslexic;
            [readerContent, writerEditor].forEach(el => {
                if (!el) return;
                el.style.fontFamily = chosenFont;
                el.style.fontSize = recommended.fontSize;
                el.style.lineHeight = recommended.lineHeight;
                el.style.letterSpacing = recommended.letterSpacing ? '0.08em' : 'normal';
                el.style.wordSpacing = recommended.letterSpacing ? '0.18em' : 'normal';
            });

            const overlaySelect = doc.getElementById('color-overlay-select');
            if (overlaySelect && recommended.tintOverlay) {
                overlaySelect.value = recommended.tintOverlay;
                overlaySelect.dispatchEvent(new root.Event('change'));
            }
            const lineHeightSelect = doc.getElementById('line-height-select');
            if (lineHeightSelect && recommended.lineHeight) {
                lineHeightSelect.value = recommended.lineHeight;
                lineHeightSelect.dispatchEvent(new root.Event('change'));
            }
        }

        if (options.seedFlashcards) {
            seedTargetedFlashcards();
        }

        return nextSettings;
    }

    function resetProfile() {
        cachedProfile = createDefaultProfile();
        persist();
        return getProfile();
    }

    function renderProfileSettingsUI() {
        if (typeof root.document === 'undefined') return;
        const summaryEl = root.document.getElementById('profile-status-summary');
        if (!summaryEl) return;
        const p = getProfile();
        const top = getTopConfusions(2).map(c => `${c.pair} (${c.count})`).join(', ');
        const parts = [
            `Font: ${p.visualPreferences.fontFamily}`,
            `Tint: ${p.visualPreferences.tintOverlay}`
        ];
        if (p.readingMetrics.sessionsCount > 0) {
            parts.push(`${p.readingMetrics.averageWpm} WPM (${p.readingMetrics.averageAccuracy}%)`);
        }
        if (top) parts.push(`Focus: ${top}`);
        summaryEl.textContent = parts.join(' • ');
    }

    function initProfileUI() {
        if (typeof root.document === 'undefined') return;
        renderProfileSettingsUI();
        root.addEventListener?.('da-profile-updated', renderProfileSettingsUI);

        const applyBtn = root.document.getElementById('btn-apply-profile');
        applyBtn?.addEventListener('click', () => {
            applyAdaptationsToWorkspace({ seedFlashcards: true });
            renderProfileSettingsUI();
            root.showToast?.('Applied personalized profile settings', '✨');
        });

        const resetBtn = root.document.getElementById('btn-reset-profile');
        resetBtn?.addEventListener('click', () => {
            resetProfile();
            renderProfileSettingsUI();
            root.showToast?.('Cognitive profile reset to defaults', '↺');
        });
    }

    if (typeof root.document !== 'undefined') {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', initProfileUI);
        } else {
            initProfileUI();
        }
    }

    root.DA_Profile = {
        STORAGE_KEY,
        getProfile,
        updateProfile,
        recordConfusion,
        recordReadingSession,
        recordWritingPattern,
        getTopConfusions,
        getRecommendedSettings,
        seedTargetedFlashcards,
        applyAdaptationsToWorkspace,
        resetProfile
    };
})(typeof window !== 'undefined' ? window : globalThis);
