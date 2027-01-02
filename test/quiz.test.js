import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createMockElement(id = '') {
    const classes = new Set();
    const listeners = {};
    const children = [];
    const attrs = {};
    const el = {
        id,
        className: '',
        textContent: '',
        innerHTML: '',
        style: {},
        dataset: {},
        children,
        classList: {
            add: (...c) => c.forEach(x => classes.add(x)),
            remove: (...c) => c.forEach(x => classes.delete(x)),
            toggle: (c, force) => {
                if (typeof force === 'boolean') {
                    if (force) classes.add(c); else classes.delete(c);
                    return force;
                }
                if (classes.has(c)) { classes.delete(c); return false; }
                classes.add(c); return true;
            },
            contains: (c) => classes.has(c)
        },
        setAttribute: (k, v) => { attrs[k] = String(v); },
        getAttribute: (k) => attrs[k] || '',
        addEventListener: (evt, fn) => {
            listeners[evt] = listeners[evt] || [];
            listeners[evt].push(fn);
        },
        click: () => {
            (listeners.click || []).forEach(fn => fn({ currentTarget: el, target: el }));
        },
        appendChild: (c) => { children.push(c); return c; },
        focus: () => {},
        querySelector: (sel) => {
            if (sel === '#quiz-body') return byId.get('quiz-body') || null;
            if (sel === '#quiz-progress-text') return byId.get('quiz-progress-text') || null;
            if (sel === '#quiz-progress-fill') return byId.get('quiz-progress-fill') || null;
            if (sel === '#btn-quiz-skip') return byId.get('btn-quiz-skip') || null;
            return null;
        },
        querySelectorAll: () => []
    };
    return el;
}

const byId = new Map();

function loadQuizSandbox(initialStorage = {}) {
    byId.clear();
    const storage = new Map(Object.entries(initialStorage));
    const modal = createMockElement('onboarding-quiz-modal');
    modal.classList.add('hidden');
    byId.set('onboarding-quiz-modal', modal);
    byId.set('quiz-body', createMockElement('quiz-body'));
    byId.set('quiz-progress-text', createMockElement('quiz-progress-text'));
    byId.set('quiz-progress-fill', createMockElement('quiz-progress-fill'));
    byId.set('btn-quiz-skip', createMockElement('btn-quiz-skip'));
    byId.set('btn-retake-quiz', createMockElement('btn-retake-quiz'));

    const doc = {
        readyState: 'complete',
        getElementById: (id) => byId.get(id) || null,
        createElement: () => createMockElement(),
        createTextNode: (t) => ({ textContent: t }),
        addEventListener: () => {}
    };
    const windowObj = {
        document: doc,
        localStorage: {
            getItem: (k) => (storage.has(k) ? storage.get(k) : null),
            setItem: (k, v) => storage.set(k, String(v)),
            removeItem: (k) => storage.delete(k)
        },
        showToast: () => {}
    };

    const code = fs.readFileSync(path.resolve('js/quiz.js'), 'utf8');
    vm.runInNewContext(code, {
        window: windowObj,
        document: doc,
        localStorage: windowObj.localStorage,
        Date,
        console
    });

    return { quiz: windowObj.DA_Quiz, storage, modal };
}

test('Quiz schema has exactly 10 valid questions covering discrimination, visual, phonetic, and goal', () => {
    const { quiz } = loadQuizSandbox();
    assert.equal(quiz.QUIZ_QUESTIONS.length, 10);

    const disc = quiz.QUIZ_QUESTIONS.filter(q => q.category === 'discrimination');
    const visual = quiz.QUIZ_QUESTIONS.filter(q => q.category.startsWith('visual-'));
    const phonetic = quiz.QUIZ_QUESTIONS.filter(q => q.category === 'phonetic');
    const goal = quiz.QUIZ_QUESTIONS.filter(q => q.category === 'goal');

    assert.equal(disc.length, 3);
    assert.equal(visual.length, 4);
    assert.equal(phonetic.length, 2);
    assert.equal(goal.length, 1);

    for (const q of quiz.QUIZ_QUESTIONS) {
        assert.equal(q.options.length, 4, `Question ${q.id} should have 4 options`);
    }
});

test('Quiz maps answers to visualPreferences, letterConfusions, starterCards, and targetView', () => {
    const { quiz } = loadQuizSandbox();
    const result = quiz.computeQuizResult([
        { questionId: 'q1-mirror-bed', value: 'deb' }, // missed b/d
        { questionId: 'q2-mirror-pq', value: 'p' },    // missed p/q
        { questionId: 'q3-mirror-was', value: 'was' }, // correct
        { questionId: 'q4-visual-crowding', value: 'airy' },
        { questionId: 'q5-visual-tint', value: 'mint' },
        { questionId: 'q6-visual-font', value: 'System' }, // auto-upgraded to OpenDyslexic due to mirror misses
        { questionId: 'q7-visual-tracking', value: 'bionic' },
        { questionId: 'q8-image-boat', value: 'boat' },
        { questionId: 'q9-image-bed', value: 'bed' },
        { questionId: 'q10-support-mode', value: 'writer' }
    ]);

    assert.equal(result.visualPreferences.tintOverlay, 'mint');
    assert.equal(result.visualPreferences.lineHeight, '2.4');
    assert.equal(result.visualPreferences.bionicReading, true);
    assert.equal(result.visualPreferences.fontFamily, 'OpenDyslexic');
    assert.equal(result.letterConfusions['b/d'], 1);
    assert.equal(result.letterConfusions['p/q'], 1);
    assert.equal(result.targetView, 'writer');
    assert.ok(result.starterCards.length >= 2);
});

test('Quiz auto-opens for first-time users and respects skip state', () => {
    const first = loadQuizSandbox();
    assert.equal(first.modal.classList.contains('hidden'), false);
    assert.equal(first.quiz.isQuizDismissedOrCompleted(), false);

    first.quiz.closeQuiz(true);
    assert.equal(first.modal.classList.contains('hidden'), true);
    assert.equal(first.storage.get('da_quiz_skipped'), 'true');
    assert.equal(first.quiz.isQuizDismissedOrCompleted(), true);

    const returning = loadQuizSandbox({ da_quiz_skipped: 'true' });
    assert.equal(returning.modal.classList.contains('hidden'), true);
});

test('All inline SVG cards and illustrations include accessible aria-label attributes', () => {
    const { quiz } = loadQuizSandbox();
    for (const q of quiz.QUIZ_QUESTIONS) {
        if (q.illustration) {
            assert.match(q.illustration, /aria-label="[^"]+"/);
        }
        for (const opt of q.options) {
            if (opt.svg) {
                assert.match(opt.svg, /aria-label="[^"]+"/);
            }
        }
    }
});

test('Quiz renders all 10 steps without throwing errors', () => {
    const { quiz, modal } = loadQuizSandbox();
    assert.equal(quiz.openQuiz({ silent: true }), true);
    assert.equal(modal.classList.contains('hidden'), false);
    assert.equal(byId.get('quiz-progress-text').textContent, 'Question 1 of 10');
});

test('Quiz computes accurate 4-stage support analysis', () => {
    const { quiz } = loadQuizSandbox();
    const base = [
        { questionId: 'q1-mirror-bed', value: 'bed' },
        { questionId: 'q2-mirror-pq', value: 'q' },
        { questionId: 'q3-mirror-was', value: 'was' },
        { questionId: 'q8-image-boat', value: 'boat' },
        { questionId: 'q9-image-bed', value: 'bed' }
    ];

    const s1 = quiz.computeQuizResult(base);
    assert.equal(s1.stageAnalysis.stage, 1);
    assert.equal(s1.matchedCount, 5);
    assert.equal(s1.totalChecked, 5);

    const s2 = quiz.computeQuizResult([{ ...base[0], value: 'deb' }, ...base.slice(1)]);
    assert.equal(s2.stageAnalysis.stage, 2);

    const s3 = quiz.computeQuizResult([
        { ...base[0], value: 'deb' },
        { ...base[1], value: 'p' },
        ...base.slice(2)
    ]);
    assert.equal(s3.stageAnalysis.stage, 3);

    const s4 = quiz.computeQuizResult([
        { ...base[0], value: 'deb' },
        { ...base[1], value: 'p' },
        { ...base[2], value: 'saw' },
        ...base.slice(3)
    ]);
    assert.equal(s4.stageAnalysis.stage, 4);
    assert.equal(s4.matchedCount, 2);
});
