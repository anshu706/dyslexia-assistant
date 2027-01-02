/**
 * Dyslexia Assistant - 10-Question Visual & Phonological Onboarding Quiz
 * Non-medical, empowering assistive personalization that discovers what the
 * user visually sees best and which letter/word patterns feel tricky.
 * Feeds results directly into window.DA_Profile.
 */
(function (root) {
    'use strict';

    const STORAGE_KEY_COMPLETED = 'da_quiz_completed';
    const STORAGE_KEY_SKIPPED = 'da_quiz_skipped';

    // =========================================================================
    // INLINE SVG ILLUSTRATIONS (100% Free & Offline, WCAG-accessible)
    // =========================================================================
    const SVG_ASSETS = {
        crowdingTight: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Tightly crowded sample text">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="28" font-family="Arial, sans-serif" font-size="14" letter-spacing="-0.6" fill="#212121">Thequickbrownfoxjumps</text>
                <text x="14" y="46" font-family="Arial, sans-serif" font-size="14" letter-spacing="-0.6" fill="#212121">overthelazydogquietly</text>
                <text x="14" y="64" font-family="Arial, sans-serif" font-size="14" letter-spacing="-0.6" fill="#212121">nearabigbrightgarden</text>
            </svg>`,
        crowdingNormal: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Standard spaced sample text">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="28" font-family="Arial, sans-serif" font-size="13.5" letter-spacing="0" fill="#212121">The quick brown fox jumps</text>
                <text x="14" y="46" font-family="Arial, sans-serif" font-size="13.5" letter-spacing="0" fill="#212121">over the lazy dog quietly</text>
                <text x="14" y="64" font-family="Arial, sans-serif" font-size="13.5" letter-spacing="0" fill="#212121">near a big bright garden</text>
            </svg>`,
        crowdingWide: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Widely spaced sample text with generous letter and word spacing">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="26" font-family="Arial, sans-serif" font-size="12.5" letter-spacing="1.4" fill="#212121">The  quick  fox</text>
                <text x="14" y="45" font-family="Arial, sans-serif" font-size="12.5" letter-spacing="1.4" fill="#212121">jumps  over  the</text>
                <text x="14" y="64" font-family="Arial, sans-serif" font-size="12.5" letter-spacing="1.4" fill="#212121">lazy  dog  today</text>
            </svg>`,
        crowdingAiry: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Extra airy spaced sample text with tall line spacing">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="23" font-family="Arial, sans-serif" font-size="13" letter-spacing="2" fill="#212121">The   quick   fox</text>
                <text x="14" y="54" font-family="Arial, sans-serif" font-size="13" letter-spacing="2" fill="#212121">near  the  garden</text>
            </svg>`,
        tintSwatch: (bg, label) => `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="${label} background tint preview">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="${bg}" stroke="#212121" stroke-width="2"/>
                <text x="16" y="34" font-family="OpenDyslexic, Arial, sans-serif" font-size="15" font-weight="700" fill="#1F2937">Calm reading</text>
                <text x="16" y="55" font-family="OpenDyslexic, Arial, sans-serif" font-size="12" fill="#1F2937">Easy on the eyes</text>
            </svg>`,
        fontSample: (fontCss, label) => `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="${label} font comparison card">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="16" y="38" font-family="${fontCss}" font-size="22" font-weight="700" fill="#1F2937">bed · p q</text>
                <text x="16" y="59" font-family="${fontCss}" font-size="13" fill="#374151">${label}</text>
            </svg>`,
        trackingPlain: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Plain paragraph without visual guides">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="24" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">Reading feels smoother</text>
                <text x="14" y="42" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">when every word stays</text>
                <text x="14" y="60" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">steady on the same line</text>
            </svg>`,
        trackingBionic: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Bionic reading paragraph with bold word beginnings">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="24" font-family="Arial, sans-serif" font-size="12.5" fill="#212121"><tspan font-weight="800">Rea</tspan>ding <tspan font-weight="800">fe</tspan>els <tspan font-weight="800">smo</tspan>other</text>
                <text x="14" y="42" font-family="Arial, sans-serif" font-size="12.5" fill="#212121"><tspan font-weight="800">wh</tspan>en <tspan font-weight="800">ev</tspan>ery <tspan font-weight="800">wo</tspan>rd <tspan font-weight="800">st</tspan>ays</text>
                <text x="14" y="60" font-family="Arial, sans-serif" font-size="12.5" fill="#212121"><tspan font-weight="800">ste</tspan>ady <tspan font-weight="800">on</tspan> <tspan font-weight="800">th</tspan>e <tspan font-weight="800">sa</tspan>me <tspan font-weight="800">li</tspan>ne</text>
            </svg>`,
        trackingSyllables: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Paragraph with syllable dots">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <text x="14" y="24" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">Read·ing feels smooth·er</text>
                <text x="14" y="42" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">when ev·ery word stays</text>
                <text x="14" y="60" font-family="Arial, sans-serif" font-size="12.5" fill="#212121">stead·y on the same line</text>
            </svg>`,
        trackingGuide: `
            <svg viewBox="0 0 220 74" class="quiz-svg-card" role="img" aria-label="Paragraph with highlighted line guide">
                <rect x="2" y="2" width="216" height="70" rx="8" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <rect x="8" y="28" width="204" height="20" rx="4" fill="#FEF3C7" stroke="#D97706" stroke-width="1"/>
                <text x="14" y="24" font-family="Arial, sans-serif" font-size="12.5" fill="#6B7280">Reading feels smoother</text>
                <text x="14" y="42" font-family="Arial, sans-serif" font-size="12.5" font-weight="700" fill="#111827">when every word stays</text>
                <text x="14" y="60" font-family="Arial, sans-serif" font-size="12.5" fill="#6B7280">steady on the same line</text>
            </svg>`,
        boat: `
            <svg viewBox="0 0 180 110" class="quiz-illustration" role="img" aria-label="Illustration of a sailboat on water">
                <rect x="2" y="2" width="176" height="106" rx="12" fill="#E0F2FE" stroke="#212121" stroke-width="2"/>
                <path d="M2 80 Q45 72 90 80 T178 80 L178 108 L2 108 Z" fill="#38BDF8"/>
                <path d="M40 76 L140 76 L124 94 L56 94 Z" fill="#B45309" stroke="#212121" stroke-width="2"/>
                <line x1="90" y1="22" x2="90" y2="76" stroke="#212121" stroke-width="3"/>
                <polygon points="92,24 134,68 92,68" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <polygon points="88,34 58,68 88,68" fill="#EC633D" stroke="#212121" stroke-width="2"/>
            </svg>`,
        bed: `
            <svg viewBox="0 0 180 110" class="quiz-illustration" role="img" aria-label="Illustration of a cozy bed with pillow and blanket">
                <rect x="2" y="2" width="176" height="106" rx="12" fill="#FEF3C7" stroke="#212121" stroke-width="2"/>
                <rect x="26" y="34" width="14" height="58" rx="4" fill="#92400E" stroke="#212121" stroke-width="2"/>
                <rect x="140" y="50" width="14" height="42" rx="4" fill="#92400E" stroke="#212121" stroke-width="2"/>
                <rect x="40" y="60" width="100" height="22" fill="#FFFBF3" stroke="#212121" stroke-width="2"/>
                <rect x="44" y="48" width="30" height="14" rx="5" fill="#FDE68A" stroke="#212121" stroke-width="2"/>
                <rect x="74" y="58" width="66" height="24" rx="4" fill="#60A5FA" stroke="#212121" stroke-width="2"/>
                <rect x="26" y="78" width="128" height="10" fill="#78350F" stroke="#212121" stroke-width="2"/>
            </svg>`
    };

    // =========================================================================
    // 10-QUESTION ONBOARDING SCHEMA
    // =========================================================================
    const QUIZ_QUESTIONS = [
        {
            id: 'q1-mirror-bed',
            category: 'discrimination',
            confusionPair: 'b/d',
            prompt: 'Tap the card that matches the target word:',
            targetDisplay: 'bed',
            speakText: 'bed',
            correctValue: 'bed',
            options: [
                { value: 'bed', label: 'bed' },
                { value: 'deb', label: 'deb' },
                { value: 'ded', label: 'ded' },
                { value: 'beb', label: 'beb' }
            ]
        },
        {
            id: 'q2-mirror-pq',
            category: 'discrimination',
            confusionPair: 'p/q',
            prompt: 'Find the exact matching letter:',
            targetDisplay: 'q',
            speakText: 'q',
            correctValue: 'q',
            options: [
                { value: 'p', label: 'p' },
                { value: 'q', label: 'q' },
                { value: 'b', label: 'b' },
                { value: 'd', label: 'd' }
            ]
        },
        {
            id: 'q3-mirror-was',
            category: 'discrimination',
            confusionPair: 'was/saw',
            prompt: 'Which word matches the one shown here?',
            targetDisplay: 'was',
            speakText: 'was',
            correctValue: 'was',
            options: [
                { value: 'saw', label: 'saw' },
                { value: 'was', label: 'was' },
                { value: 'raw', label: 'raw' },
                { value: 'war', label: 'war' }
            ]
        },
        {
            id: 'q4-visual-crowding',
            category: 'visual-spacing',
            prompt: 'Which text spacing looks clearest and easiest to read?',
            options: [
                { value: 'tight', label: 'Tight Spacing', svg: SVG_ASSETS.crowdingTight, map: { letterSpacing: false, lineHeight: '1.6' } },
                { value: 'normal', label: 'Standard', svg: SVG_ASSETS.crowdingNormal, map: { letterSpacing: false, lineHeight: '1.6' } },
                { value: 'wide', label: 'Wide & Relaxed', svg: SVG_ASSETS.crowdingWide, map: { letterSpacing: true, lineHeight: '2.0' } },
                { value: 'airy', label: 'Extra Airy', svg: SVG_ASSETS.crowdingAiry, map: { letterSpacing: true, lineHeight: '2.4' } }
            ]
        },
        {
            id: 'q5-visual-tint',
            category: 'visual-tint',
            prompt: 'Which background feels calmest on your eyes?',
            options: [
                { value: 'none', label: 'Bright White', svg: SVG_ASSETS.tintSwatch('#FFFFFF', 'Bright White'), map: { tintOverlay: 'none' } },
                { value: 'cream', label: 'Soft Cream', svg: SVG_ASSETS.tintSwatch('#FBF6E8', 'Soft Cream'), map: { tintOverlay: 'cream' } },
                { value: 'mint', label: 'Sage Green', svg: SVG_ASSETS.tintSwatch('#CDE4D6', 'Sage Green'), map: { tintOverlay: 'mint' } },
                { value: 'blue', label: 'Sky Blue', svg: SVG_ASSETS.tintSwatch('#CFE0EF', 'Sky Blue'), map: { tintOverlay: 'blue' } }
            ]
        },
        {
            id: 'q6-visual-font',
            category: 'visual-font',
            prompt: 'Which font shape feels easiest to tell apart?',
            options: [
                { value: 'System', label: 'System Sans', svg: SVG_ASSETS.fontSample('system-ui, Arial, sans-serif', 'System Sans'), map: { fontFamily: 'System' } },
                { value: 'OpenDyslexic', label: 'OpenDyslexic', svg: SVG_ASSETS.fontSample('OpenDyslexic, Arial, sans-serif', 'OpenDyslexic'), map: { fontFamily: 'OpenDyslexic' } },
                { value: 'Lexend', label: 'Lexend', svg: SVG_ASSETS.fontSample('Lexend, Arial, sans-serif', 'Lexend'), map: { fontFamily: 'Lexend' } },
                { value: 'Ransom', label: 'Ransom Note', svg: SVG_ASSETS.fontSample("'Ransom Note', OpenDyslexic, sans-serif", 'Ransom Note'), map: { fontFamily: 'Ransom' } }
            ]
        },
        {
            id: 'q7-visual-tracking',
            category: 'visual-tracking',
            prompt: 'Which reading guide helps your eyes follow along best?',
            options: [
                { value: 'plain', label: 'Plain Text', svg: SVG_ASSETS.trackingPlain, map: { bionicReading: false, syllables: false, rulerType: 'line' } },
                { value: 'bionic', label: 'Bionic Bold', svg: SVG_ASSETS.trackingBionic, map: { bionicReading: true, syllables: false } },
                { value: 'syllables', label: 'Syllable Dots', svg: SVG_ASSETS.trackingSyllables, map: { syllables: true, bionicReading: false } },
                { value: 'guide', label: 'Line Guide', svg: SVG_ASSETS.trackingGuide, map: { rulerType: 'mask', wordFocusBox: true } }
            ]
        },
        {
            id: 'q8-image-boat',
            category: 'phonetic',
            confusionPair: 'b/d',
            prompt: 'Pick the word that matches this picture:',
            illustration: SVG_ASSETS.boat,
            speakText: 'boat',
            correctValue: 'boat',
            options: [
                { value: 'doat', label: 'doat' },
                { value: 'boat', label: 'boat' },
                { value: 'bota', label: 'bota' },
                { value: 'poat', label: 'poat' }
            ]
        },
        {
            id: 'q9-image-bed',
            category: 'phonetic',
            confusionPair: 'b/d',
            prompt: 'Pick the word that matches this picture:',
            illustration: SVG_ASSETS.bed,
            speakText: 'bed',
            correctValue: 'bed',
            options: [
                { value: 'deb', label: 'deb' },
                { value: 'ded', label: 'ded' },
                { value: 'bed', label: 'bed' },
                { value: 'ped', label: 'ped' }
            ]
        },
        {
            id: 'q10-support-mode',
            category: 'goal',
            prompt: 'How do you want to use your workspace most today?',
            options: [
                { value: 'reader', label: '📖 Reading documents', description: 'Load PDFs, DOCX, or paste articles' },
                { value: 'writer', label: '✍️ Writing & spelling', description: 'Draft with gentle phonetic help' },
                { value: 'speech', label: '🔊 Speaking / Read-Aloud', description: 'Listen & follow highlighted words' },
                { value: 'flashcards', label: '🃏 Flashcards', description: 'Practice tricky words with SRS' }
            ]
        }
    ];

    // =========================================================================
    // PROFILE MAPPING (Pure, testable)
    // =========================================================================
    function computeStageAnalysis(missedCount, totalChecked, confusions) {
        const matchedCount = Math.max(0, totalChecked - missedCount);
        const topPairs = Object.keys(confusions || {});
        const pairsNote = topPairs.length > 0
            ? `Mirror/word patterns to practice gently: ${topPairs.join(', ')}.`
            : 'No mirror-letter reversals stood out in these questions.';

        if (missedCount <= 0) {
            return {
                stage: 1,
                badge: 'Stage 1 of 4',
                label: 'Smooth & Comfortable Stage',
                bg: '#DCFCE7',
                summary: `You matched ${matchedCount} of ${totalChecked} letter and word checks smoothly. Your eyes handled visual matching comfortably with minimal strain.`,
                advice: `Focus on keeping your favorite calm tint and font to reduce fatigue during longer reading sessions. ${pairsNote}`
            };
        }
        if (missedCount === 1) {
            return {
                stage: 2,
                badge: 'Stage 2 of 4',
                label: 'Light Support Stage',
                bg: '#DBEAFE',
                summary: `You matched ${matchedCount} of ${totalChecked} checks cleanly, with just 1 tricky moment. Light spacing and a calming background tint can make reading feel effortless.`,
                advice: `Try relaxed letter spacing with your chosen tint. ${pairsNote}`
            };
        }
        if (missedCount === 2) {
            return {
                stage: 3,
                badge: 'Stage 3 of 4',
                label: 'Guided Support Stage',
                bg: '#FEF3C7',
                summary: `You matched ${matchedCount} of ${totalChecked} checks, showing that a few look-alike letters or words felt tricky today. Extra visual structure helps your eyes stay anchored.`,
                advice: `We recommend OpenDyslexic or Lexend font with wide spacing, Bionic Reading or Syllable Dots, and short flashcard practice. ${pairsNote}`
            };
        }
        return {
            stage: 4,
            badge: 'Stage 4 of 4',
            label: 'Focused Support Stage',
            bg: '#FFEDD5',
            summary: `You matched ${matchedCount} of ${totalChecked} checks — several mirror letters and phonetic patterns felt challenging right now. That is completely normal and very common for dyslexic readers.`,
            advice: `We recommend weighted OpenDyslexic text, extra-wide spacing, a calming pastel tint, Read-Aloud audio support, and gentle daily flashcard practice. ${pairsNote}`
        };
    }

    function computeQuizResult(answers) {
        const safeAnswers = Array.isArray(answers) ? answers : [];
        const visualPreferences = {
            fontFamily: 'OpenDyslexic',
            fontSize: '20px',
            lineHeight: '2.0',
            letterSpacing: true,
            tintOverlay: 'blue',
            bionicReading: false,
            syllables: false
        };
        const confusions = {};
        let targetView = 'reader';
        let startSpeech = false;
        let missedCount = 0;
        let totalChecked = 0;

        for (const ans of safeAnswers) {
            const q = QUIZ_QUESTIONS.find(item => item.id === ans.questionId);
            if (!q) continue;

            if (q.category === 'discrimination' || q.category === 'phonetic') {
                totalChecked++;
                if (ans.value !== q.correctValue) {
                    missedCount++;
                    if (q.confusionPair) {
                        confusions[q.confusionPair] = (confusions[q.confusionPair] || 0) + 1;
                    }
                }
            } else if (q.category.startsWith('visual-')) {
                const opt = q.options.find(o => o.value === ans.value);
                if (opt && opt.map) {
                    Object.assign(visualPreferences, opt.map);
                }
            } else if (q.category === 'goal') {
                if (ans.value === 'writer') targetView = 'writer';
                else if (ans.value === 'flashcards') targetView = 'flashcards';
                else {
                    targetView = 'reader';
                    if (ans.value === 'speech') startSpeech = true;
                }
            }
        }

        // Gentle supportive boost: if any mirror pair felt tricky, ensure wide spacing & OpenDyslexic if still System
        const topPairs = Object.keys(confusions);
        if (topPairs.length > 0 && visualPreferences.fontFamily === 'System') {
            visualPreferences.fontFamily = 'OpenDyslexic';
            visualPreferences.letterSpacing = true;
        }

        const starterCards = topPairs.map(pair => `${pair} practice card`);
        const effectiveTotal = totalChecked || QUIZ_QUESTIONS.filter(q => q.category === 'discrimination' || q.category === 'phonetic').length;
        const stageAnalysis = computeStageAnalysis(missedCount, effectiveTotal, confusions);

        return {
            visualPreferences,
            letterConfusions: confusions,
            targetView,
            startSpeech,
            starterCards,
            missedCount,
            totalChecked: effectiveTotal,
            matchedCount: Math.max(0, effectiveTotal - missedCount),
            stageAnalysis,
            completedAt: Date.now()
        };
    }

    // =========================================================================
    // STORAGE HELPERS
    // =========================================================================
    function isQuizDismissedOrCompleted() {
        try {
            return (
                root.localStorage?.getItem(STORAGE_KEY_COMPLETED) === 'true' ||
                root.localStorage?.getItem(STORAGE_KEY_SKIPPED) === 'true'
            );
        } catch {
            return false;
        }
    }

    function markSkipped() {
        try {
            root.localStorage?.setItem(STORAGE_KEY_SKIPPED, 'true');
        } catch { /* ignore */ }
    }

    function markCompleted() {
        try {
            root.localStorage?.setItem(STORAGE_KEY_COMPLETED, 'true');
            root.localStorage?.removeItem(STORAGE_KEY_SKIPPED);
        } catch { /* ignore */ }
    }

    function speakWord(text) {
        if (!text || typeof root.speechSynthesis === 'undefined') return;
        try {
            root.speechSynthesis.cancel();
            const utt = new root.SpeechSynthesisUtterance(text);
            utt.rate = 0.85;
            root.speechSynthesis.speak(utt);
        } catch { /* ignore */ }
    }

    // =========================================================================
    // QUIZ CONTROLLER / UI RENDERER
    // =========================================================================
    const state = {
        index: 0,
        answers: [],
        questionStartedAt: 0,
        isOpen: false,
        focusedOptionIndex: 0
    };

    function getModal() {
        return typeof root.document !== 'undefined'
            ? root.document.getElementById('onboarding-quiz-modal')
            : null;
    }

    function openQuiz(options = {}) {
        const modal = getModal();
        if (!modal) return false;
        state.index = 0;
        state.answers = [];
        state.focusedOptionIndex = 0;
        state.isOpen = true;
        modal.classList.remove('hidden');
        modal.setAttribute('aria-hidden', 'false');
        root.document?.body?.classList?.add('quiz-gate-active');
        renderStep();
        if (!options.silent) {
            root.showToast?.('Personalize your reading space — skip anytime!', '✨');
        }
        return true;
    }

    function closeQuiz(skipped = false) {
        const modal = getModal();
        if (modal) {
            modal.classList.add('hidden');
            modal.setAttribute('aria-hidden', 'true');
        }
        root.document?.body?.classList?.remove('quiz-gate-active');
        state.isOpen = false;
        if (skipped) {
            markSkipped();
            root.showToast?.('Quiz skipped — retake anytime in Settings.', 'ℹ️');
        }
    }

    function selectAnswer(value) {
        const q = QUIZ_QUESTIONS[state.index];
        if (!q) return;
        const reactionMs = Math.max(0, Date.now() - state.questionStartedAt);
        state.answers.push({
            questionId: q.id,
            value,
            reactionMs
        });

        if (state.index < QUIZ_QUESTIONS.length - 1) {
            state.index++;
            state.focusedOptionIndex = 0;
            renderStep();
        } else {
            renderSummary();
        }
    }

    function syncWorkspaceControls(vp) {
        const doc = root.document;
        if (!doc || !vp) return;

        const fontMap = {
            OpenDyslexic: "'OpenDyslexic', Arial, sans-serif",
            Lexend: "'Lexend', sans-serif",
            Comic: "'Comic Sans MS', 'Comic Sans', cursive",
            Ransom: "'Ransom Note', 'OpenDyslexic', sans-serif",
            System: 'system-ui, -apple-system, sans-serif'
        };
        const chosenFont = fontMap[vp.fontFamily] || fontMap.OpenDyslexic;
        const lsVal = vp.letterSpacing ? '0.08em' : 'normal';
        const wsVal = vp.letterSpacing ? '0.18em' : 'normal';

        ['reader-content', 'writer-editor', 'editor-content'].forEach((id) => {
            const el = doc.getElementById(id);
            if (!el) return;
            el.style.fontFamily = chosenFont;
            if (vp.fontSize) el.style.fontSize = vp.fontSize;
            if (vp.lineHeight) el.style.lineHeight = vp.lineHeight;
            el.style.letterSpacing = lsVal;
            el.style.wordSpacing = wsVal;
        });

        const tintClass = vp.tintOverlay && vp.tintOverlay !== 'none' ? `tint-${vp.tintOverlay}` : '';
        [
            doc.getElementById('reader-content'),
            doc.querySelector?.('.reader-container'),
            doc.querySelector?.('.writer-container')
        ].forEach((el) => {
            if (!el || !el.className) return;
            el.className = el.className.replace(/\btint-\S+/g, '').trim();
            if (tintClass) el.classList.add(tintClass);
        });

        const fontSelect = doc.getElementById('font-select');
        if (fontSelect) {
            const selectValMap = {
                OpenDyslexic: 'OpenDyslexic',
                Lexend: 'Lexend',
                Ransom: 'RansomNote',
                System: 'Arial',
                Comic: 'Verdana'
            };
            const mapped = selectValMap[vp.fontFamily] || 'OpenDyslexic';
            fontSelect.value = mapped;
        }
        const sizeSelect = doc.getElementById('font-size-select');
        if (sizeSelect && vp.fontSize) {
            sizeSelect.value = String(vp.fontSize).replace('px', '');
        }
        const spacingSelect = doc.getElementById('spacing-select');
        if (spacingSelect) {
            spacingSelect.value = vp.letterSpacing ? '2' : '0';
        }
        const overlaySelect = doc.getElementById('color-overlay-select');
        if (overlaySelect && vp.tintOverlay) {
            overlaySelect.value = vp.tintOverlay === 'mint' ? 'sage' : vp.tintOverlay;
        }
        const lineHeightSelect = doc.getElementById('line-height-select');
        if (lineHeightSelect && vp.lineHeight) {
            lineHeightSelect.value = String(vp.lineHeight);
        }
        const bionicBtn = doc.getElementById('btn-bionic');
        if (bionicBtn) {
            bionicBtn.classList.toggle('active', Boolean(vp.bionicReading));
            bionicBtn.setAttribute('aria-pressed', String(Boolean(vp.bionicReading)));
        }
        const wordBoxBtn = doc.getElementById('btn-word-box');
        if (wordBoxBtn && vp.wordFocusBox !== undefined) {
            wordBoxBtn.classList.toggle('active', Boolean(vp.wordFocusBox));
        }
    }

    function applyAndFinish(result) {
        markCompleted();

        if (root.DA_Profile) {
            const summary = `Font: ${result.visualPreferences.fontFamily}, Tint: ${result.visualPreferences.tintOverlay}, View: ${result.targetView}`;
            root.DA_Profile.updateProfile({
                visualPreferences: result.visualPreferences,
                letterConfusions: result.letterConfusions,
                quizCompleted: true,
                quizCompletedAt: result.completedAt,
                quizSummary: summary
            });
            root.DA_Profile.applyAdaptationsToWorkspace({ seedFlashcards: true });
        }

        if (typeof root.DA_applySettings === 'function') {
            root.DA_applySettings(result.visualPreferences);
        }
        syncWorkspaceControls(result.visualPreferences);

        closeQuiz(false);

        if (typeof root.DA_switchView === 'function') {
            root.DA_switchView(result.targetView);
        }
        if (result.startSpeech) {
            (root.document?.getElementById('btn-tts-play') || root.document?.getElementById('tts-play'))?.click();
        }

        const vp = result.visualPreferences;
        // Clear one-time ?quiz=1 / ?tint= query params so refreshing keeps personalized settings
        try {
            if (root.history?.replaceState && root.location) {
                const url = new URL(root.location.href);
                if (url.searchParams.has('quiz') || url.searchParams.has('tint')) {
                    url.searchParams.delete('quiz');
                    url.searchParams.delete('tint');
                    root.history.replaceState({}, '', url.pathname + url.search + url.hash);
                }
            }
        } catch { /* ignore */ }
        root.showToast?.(`Personalized: ${vp.fontFamily} · ${vp.tintOverlay} · ${result.targetView}`, '🎉');
    }

    function renderStep() {
        const modal = getModal();
        if (!modal) return;
        const body = modal.querySelector('#quiz-body');
        const progressText = modal.querySelector('#quiz-progress-text');
        const progressFill = modal.querySelector('#quiz-progress-fill');
        const q = QUIZ_QUESTIONS[state.index];
        if (!body || !q) return;

        state.questionStartedAt = Date.now();
        const stepNum = state.index + 1;
        const pct = Math.round((stepNum / QUIZ_QUESTIONS.length) * 100);
        if (progressText) progressText.textContent = `Question ${stepNum} of ${QUIZ_QUESTIONS.length}`;
        if (progressFill) {
            progressFill.style.width = `${pct}%`;
            progressFill.parentElement?.setAttribute?.('aria-valuenow', String(stepNum));
        }

        body.innerHTML = '';

        const promptEl = root.document.createElement('h3');
        promptEl.className = 'quiz-prompt';
        promptEl.id = 'quiz-current-prompt';
        promptEl.textContent = q.prompt;
        body.appendChild(promptEl);

        if (q.targetDisplay || q.illustration || q.speakText) {
            const stimulus = root.document.createElement('div');
            stimulus.className = 'quiz-stimulus';

            if (q.illustration) {
                const illuWrap = root.document.createElement('div');
                illuWrap.innerHTML = q.illustration;
                stimulus.appendChild(illuWrap);
            }
            if (q.targetDisplay) {
                const badge = root.document.createElement('div');
                badge.className = 'quiz-target-word';
                badge.textContent = q.targetDisplay;
                stimulus.appendChild(badge);
            }
            if (q.speakText) {
                const hearBtn = root.document.createElement('button');
                hearBtn.type = 'button';
                hearBtn.className = 'quiz-hear-btn';
                hearBtn.textContent = '🔊 Hear it';
                hearBtn.setAttribute('aria-label', `Hear the word ${q.speakText}`);
                hearBtn.addEventListener('click', () => speakWord(q.speakText));
                stimulus.appendChild(hearBtn);
            }
            body.appendChild(stimulus);
        }

        const grid = root.document.createElement('div');
        grid.className = 'quiz-options-grid';
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-labelledby', 'quiz-current-prompt');

        q.options.forEach((opt, idx) => {
            const btn = root.document.createElement('button');
            btn.type = 'button';
            btn.className = `quiz-option-card${opt.svg ? ' has-svg' : ''}`;
            btn.dataset.optionIndex = String(idx);
            btn.dataset.optionValue = opt.value;

            const keyHint = root.document.createElement('span');
            keyHint.className = 'quiz-key-hint';
            keyHint.setAttribute('aria-hidden', 'true');
            keyHint.textContent = String(idx + 1);
            btn.appendChild(keyHint);

            if (opt.svg) {
                const svgWrap = root.document.createElement('div');
                svgWrap.className = 'quiz-svg-wrap';
                svgWrap.innerHTML = opt.svg;
                btn.appendChild(svgWrap);
            }

            const labelEl = root.document.createElement('span');
            labelEl.className = 'quiz-option-label';
            labelEl.textContent = opt.label;
            btn.appendChild(labelEl);

            if (opt.description) {
                const descEl = root.document.createElement('span');
                descEl.className = 'quiz-option-desc';
                descEl.textContent = opt.description;
                btn.appendChild(descEl);
            }

            btn.addEventListener('click', () => selectAnswer(opt.value));
            btn.addEventListener('focus', () => { state.focusedOptionIndex = idx; });
            grid.appendChild(btn);
        });

        body.appendChild(grid);
        grid.querySelector('.quiz-option-card')?.focus?.();
    }

    function isLandingContext() {
        const modal = getModal();
        if (modal?.getAttribute?.('data-context') === 'landing') return true;
        const p = root.location?.pathname || '';
        return p === '/' || p === '/index.html';
    }

    function saveResultWithoutRedirect(result) {
        markCompleted();
        try {
            const existingSettings = JSON.parse(root.localStorage?.getItem('da_settings') || '{}');
            root.localStorage?.setItem('da_settings', JSON.stringify({
                ...existingSettings,
                ...result.visualPreferences
            }));
            root.localStorage?.setItem('da_quiz_last_analysis', JSON.stringify({
                stage: result.stageAnalysis?.stage,
                label: result.stageAnalysis?.label,
                matchedCount: result.matchedCount,
                totalChecked: result.totalChecked,
                letterConfusions: result.letterConfusions,
                completedAt: result.completedAt
            }));
        } catch { /* ignore */ }

        if (root.DA_Profile) {
            const summary = `${result.stageAnalysis?.label || 'Personalized'} • Font: ${result.visualPreferences.fontFamily}, Tint: ${result.visualPreferences.tintOverlay}`;
            root.DA_Profile.updateProfile({
                visualPreferences: result.visualPreferences,
                letterConfusions: result.letterConfusions,
                quizCompleted: true,
                quizCompletedAt: result.completedAt,
                quizSummary: summary
            });
            root.DA_Profile.applyAdaptationsToWorkspace({ seedFlashcards: true });
        }

        if (typeof root.DA_applySettings === 'function') {
            root.DA_applySettings(result.visualPreferences);
        }
        syncWorkspaceControls(result.visualPreferences);
    }

    function renderSummary() {
        const modal = getModal();
        if (!modal) return;
        const body = modal.querySelector('#quiz-body');
        const progressText = modal.querySelector('#quiz-progress-text');
        const progressFill = modal.querySelector('#quiz-progress-fill');
        if (!body) return;

        const result = computeQuizResult(state.answers);
        saveResultWithoutRedirect(result);

        if (progressText) progressText.textContent = 'Analysis Ready — 10 of 10';
        if (progressFill) progressFill.style.width = '100%';

        const sa = result.stageAnalysis;
        const vp = result.visualPreferences;
        const helpers = [];
        if (vp.bionicReading) helpers.push('Bionic Reading');
        if (vp.syllables) helpers.push('Syllable Dots');
        if (vp.letterSpacing) helpers.push('Wide Spacing');
        const helpersText = helpers.length ? helpers.join(', ') : 'Balanced Spacing';

        const pairsText = result.starterCards.length
            ? result.starterCards.join(', ')
            : 'Core starter deck ready';

        body.innerHTML = '';

        const wrap = root.document.createElement('div');
        wrap.className = 'quiz-summary-card';

        const title = root.document.createElement('h3');
        title.className = 'quiz-prompt';
        title.textContent = 'Your Reading Support Analysis';
        wrap.appendChild(title);

        // 4-Stage Visual Analysis Card
        const stageCard = root.document.createElement('div');
        stageCard.className = 'quiz-stage-card';
        stageCard.style.backgroundColor = sa.bg;

        const stageTop = root.document.createElement('div');
        stageTop.className = 'quiz-stage-top';

        const stageHeading = root.document.createElement('h4');
        stageHeading.className = 'quiz-stage-title';
        stageHeading.textContent = sa.label;

        const stageBadge = root.document.createElement('span');
        stageBadge.className = 'quiz-stage-badge';
        stageBadge.textContent = sa.badge;

        stageTop.appendChild(stageHeading);
        stageTop.appendChild(stageBadge);
        stageCard.appendChild(stageTop);

        const meter = root.document.createElement('div');
        meter.className = 'quiz-stage-meter';
        meter.setAttribute('role', 'img');
        meter.setAttribute('aria-label', `${sa.badge}: ${sa.label}`);
        for (let i = 1; i <= 4; i++) {
            const seg = root.document.createElement('div');
            seg.className = `quiz-stage-seg${i <= sa.stage ? ' active' : ''}`;
            meter.appendChild(seg);
        }
        stageCard.appendChild(meter);

        const labelsRow = root.document.createElement('div');
        labelsRow.className = 'quiz-stage-labels';
        ['Smooth', 'Light', 'Guided', 'Focused'].forEach(lbl => {
            const sp = root.document.createElement('span');
            sp.textContent = lbl;
            labelsRow.appendChild(sp);
        });
        stageCard.appendChild(labelsRow);

        const desc = root.document.createElement('p');
        desc.className = 'quiz-stage-desc';
        desc.textContent = sa.summary;
        stageCard.appendChild(desc);

        const advice = root.document.createElement('p');
        advice.className = 'quiz-stage-desc';
        advice.style.fontWeight = '600';
        advice.textContent = sa.advice;
        stageCard.appendChild(advice);

        wrap.appendChild(stageCard);

        const disclaimer = root.document.createElement('p');
        disclaimer.className = 'quiz-disclaimer';
        disclaimer.textContent = 'Note: This is an assistive reading-comfort estimate to help tailor your tools — it is not a medical diagnosis.';
        wrap.appendChild(disclaimer);

        const list = root.document.createElement('ul');
        list.className = 'quiz-summary-list';
        [
            ['Letter & Word Match', `${result.matchedCount} of ${result.totalChecked} matched comfortably`],
            ['Recommended Font', vp.fontFamily],
            ['Background Tint', vp.tintOverlay],
            ['Reading Helpers', helpersText],
            ['Starter Flashcards', pairsText],
            ['Best Starting Tool', result.targetView.charAt(0).toUpperCase() + result.targetView.slice(1)]
        ].forEach(([k, v]) => {
            const li = root.document.createElement('li');
            const strong = root.document.createElement('strong');
            strong.textContent = `${k}: `;
            li.appendChild(strong);
            li.appendChild(root.document.createTextNode(String(v)));
            list.appendChild(li);
        });
        wrap.appendChild(list);

        const actions = root.document.createElement('div');
        actions.className = 'quiz-summary-actions';

        const retakeBtn = root.document.createElement('button');
        retakeBtn.type = 'button';
        retakeBtn.className = 'quiz-secondary-btn';
        retakeBtn.textContent = 'Retake Quiz';
        retakeBtn.addEventListener('click', () => openQuiz({ silent: true }));
        actions.appendChild(retakeBtn);

        const finishBtn = root.document.createElement('button');
        finishBtn.type = 'button';
        finishBtn.id = 'btn-quiz-apply-finish';
        finishBtn.className = 'quiz-finish-btn';
        if (isLandingContext()) {
            finishBtn.textContent = 'Done — Stay on Home Page';
            finishBtn.addEventListener('click', () => {
                closeQuiz(false);
                root.showToast?.('Your analysis is saved! Open the Workspace anytime.', '✓');
            });
        } else {
            finishBtn.textContent = 'Save & Close';
            finishBtn.addEventListener('click', () => {
                closeQuiz(false);
                root.showToast?.('Your personalized setup is saved!', '✓');
            });
        }
        actions.appendChild(finishBtn);

        wrap.appendChild(actions);
        body.appendChild(wrap);
        finishBtn.focus?.();
    }

    function handleKeydown(e) {
        if (!state.isOpen) return;
        const modal = getModal();
        if (!modal || modal.classList.contains('hidden')) return;

        if (e.key === 'Escape') {
            e.preventDefault();
            closeQuiz(true);
            return;
        }

        const cards = Array.from(modal.querySelectorAll('.quiz-option-card'));
        if (cards.length === 0) return;

        if (['1', '2', '3', '4'].includes(e.key)) {
            const idx = Number(e.key) - 1;
            if (cards[idx]) {
                e.preventDefault();
                cards[idx].click();
            }
            return;
        }

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            state.focusedOptionIndex = (state.focusedOptionIndex + 1) % cards.length;
            cards[state.focusedOptionIndex]?.focus?.();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            state.focusedOptionIndex = (state.focusedOptionIndex - 1 + cards.length) % cards.length;
            cards[state.focusedOptionIndex]?.focus?.();
        }
    }

    function initQuizUI() {
        if (typeof root.document === 'undefined') return;
        const modal = getModal();
        if (!modal) return;

        modal.querySelector('#btn-quiz-skip')?.addEventListener('click', () => closeQuiz(true));
        root.document.getElementById('btn-retake-quiz')?.addEventListener('click', () => {
            root.document.getElementById('settings-modal')?.classList.add('hidden');
            openQuiz();
        });
        root.document.addEventListener('keydown', handleKeydown);

        // Auto-open only when ?quiz=1 is set or in Workspace for first-time users (never auto-pop on Landing Page)
        let forceQuiz = false;
        try {
            const params = new URLSearchParams(root.location?.search || '');
            forceQuiz = params.get('quiz') === '1';
        } catch { /* ignore */ }

        if (forceQuiz || (!isLandingContext() && !isQuizDismissedOrCompleted())) {
            openQuiz({ silent: true });
        }
    }

    if (typeof root.document !== 'undefined') {
        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', initQuizUI);
        } else {
            initQuizUI();
        }
    }

    root.DA_Quiz = {
        STORAGE_KEY_COMPLETED,
        STORAGE_KEY_SKIPPED,
        QUIZ_QUESTIONS,
        computeQuizResult,
        isQuizDismissedOrCompleted,
        openQuiz,
        closeQuiz,
        markSkipped,
        markCompleted
    };
})(typeof window !== 'undefined' ? window : globalThis);
