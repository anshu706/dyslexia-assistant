/**
 * Dyslexia Assistant - Unified Cognitive Profile Engine Tests
 * Validates profile persistence, schema sanitization, confusion tracking,
 * adaptive recommendations, flashcard seeding, and reset behavior.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { resolve } from 'node:path';

function loadProfileEngine(initialStorage = {}, existingCards = []) {
    const store = { ...initialStorage };
    const events = [];

    class MockCustomEvent {
        constructor(type, init = {}) {
            this.type = type;
            this.detail = init.detail;
        }
    }

    const sandbox = {
        console,
        Date,
        Math,
        JSON,
        Number,
        String,
        Boolean,
        Array,
        Object,
        Set,
        CustomEvent: MockCustomEvent,
        localStorage: {
            getItem(key) {
                return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
            },
            setItem(key, val) {
                store[key] = String(val);
            }
        },
        dispatchEvent(ev) {
            events.push(ev);
        },
        DA_getFlashcards() {
            return existingCards;
        }
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;

    const code = fs.readFileSync(resolve('js/profile-engine.js'), 'utf8');
    vm.runInNewContext(code, sandbox, { filename: 'js/profile-engine.js' });

    return { api: sandbox.DA_Profile, store, events };
}

test('Profile Engine: initializes with safe defaults', () => {
    const { api } = loadProfileEngine();
    const profile = api.getProfile();
    assert.equal(profile.visualPreferences.fontFamily, 'OpenDyslexic');
    assert.equal(profile.visualPreferences.tintOverlay, 'cream');
    assert.equal(profile.quizCompleted, false);
    assert.equal(profile.readingMetrics.sessionsCount, 0);
});

test('Profile Engine: tracks letter confusions and ranks top confusions', () => {
    const { api, store } = loadProfileEngine();
    api.recordConfusion('b/d', 3);
    api.recordConfusion('was/saw', 2);
    api.recordConfusion('p/q', 1);

    const top = JSON.parse(JSON.stringify(api.getTopConfusions(2)));
    assert.deepEqual(top, [
        { pair: 'b/d', count: 3 },
        { pair: 'was/saw', count: 2 }
    ]);

    const persisted = JSON.parse(store[api.STORAGE_KEY]);
    assert.equal(persisted.letterConfusions['b/d'], 3);
});

test('Profile Engine: records reading sessions and computes running averages', () => {
    const { api } = loadProfileEngine();
    api.recordReadingSession({ wpm: 70, accuracy: 80, wordsRead: 140, missedWords: ['was', 'quiet'] });
    api.recordReadingSession({ wpm: 90, accuracy: 90, wordsRead: 180, missedWords: ['quiet', 'through'] });

    const profile = api.getProfile();
    assert.equal(profile.readingMetrics.sessionsCount, 2);
    assert.equal(profile.readingMetrics.totalWordsRead, 320);
    assert.equal(profile.readingMetrics.averageWpm, 80);
    assert.equal(profile.readingMetrics.averageAccuracy, 85);
    assert.deepEqual(profile.readingMetrics.missedWords, ['through', 'quiet', 'was']);
});

test('Profile Engine: sanitizes invalid profile values and strips unsafe characters', () => {
    const { api } = loadProfileEngine();
    const updated = api.updateProfile({
        visualPreferences: {
            fontFamily: 'InvalidFont',
            tintOverlay: 'neon-pink',
            fontSize: '24px'
        },
        readingMetrics: {
            averageWpm: -50,
            missedWords: ['<script>alert(1)</script>', 'friend']
        }
    });

    assert.equal(updated.visualPreferences.fontFamily, 'OpenDyslexic');
    assert.equal(updated.visualPreferences.tintOverlay, 'cream');
    assert.equal(updated.visualPreferences.fontSize, '24px');
    assert.equal(updated.readingMetrics.averageWpm, 0);
    assert.ok(!updated.readingMetrics.missedWords[0].includes('<'));
    assert.ok(updated.readingMetrics.missedWords.includes('friend'));
});

test('Profile Engine: computes adaptive recommendations and seeds non-duplicate flashcards', () => {
    const { api, events } = loadProfileEngine({}, [{ front: 'b vs d', back: 'existing' }]);
    api.updateProfile({ visualPreferences: { fontFamily: 'System' } });
    api.recordConfusion('b/d', 2);
    api.recordConfusion('p/q', 2);
    api.recordReadingSession({ wpm: 75, accuracy: 82, missedWords: ['there', 'their', 'quite'] });

    const rec = api.getRecommendedSettings();
    assert.equal(rec.fontFamily, 'OpenDyslexic');
    assert.equal(rec.letterSpacing, true);
    assert.equal(rec.bionicReading, true);
    assert.equal(rec.syllables, true);

    const added = api.seedTargetedFlashcards();
    assert.equal(added, 4); // p vs q + 3 missedWords (b vs d skipped as duplicate)
    const cardEvents = events.filter(e => e.type === 'add-flashcard');
    assert.equal(cardEvents.length, 4);
    assert.ok(cardEvents.some(e => e.detail.front === 'p vs q'));
});

test('Profile Engine: resetProfile restores defaults', () => {
    const { api } = loadProfileEngine();
    api.recordConfusion('b/d', 5);
    api.updateProfile({ quizCompleted: true });

    const reset = api.resetProfile();
    assert.equal(reset.letterConfusions['b/d'], 0);
    assert.equal(reset.quizCompleted, false);
});
