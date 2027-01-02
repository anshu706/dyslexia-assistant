/**
 * Dyslexia Assistant - Main Application Controller
 * Handles view routing, settings modal, toast notifications, keyboard shortcuts.
 */

function initDyslexiaApp() {
    if (window.__DA_APP_INITIALIZED) return;
    window.__DA_APP_INITIALIZED = true;

    // =========================================================================
    // VIEW ROUTING
    // =========================================================================
    const navBtns = document.querySelectorAll('.sidebar-nav .nav-btn');
    const viewPanels = document.querySelectorAll('.view-panel');

    function switchView(viewId) {
        navBtns.forEach(btn => {
            btn.classList.remove('active');
            btn.removeAttribute('aria-current');
            if (btn.getAttribute('data-view') === viewId) {
                btn.classList.add('active');
                btn.setAttribute('aria-current', 'page');
            }
        });
        viewPanels.forEach(panel => {
            const isTarget = panel.id === `view-${viewId}` || panel.id === `panel-${viewId}`;
            panel.classList.toggle('active', isTarget);
            panel.classList.toggle('hidden', !isTarget);
            panel.hidden = !isTarget;
        });

        // Contextual toolbar visibility (supports both legacy app.html and React WorkspaceApp.jsx)
        const readerTools = document.querySelector('.reader-tools');
        if (readerTools) {
            readerTools.style.display = viewId === 'reader' ? 'flex' : 'none';
        }
        const writerTools = document.getElementById('writer-tools');
        const flashcardTools = document.getElementById('flashcard-tools');
        const readerToolsById = document.getElementById('reader-tools');
        if (readerToolsById) readerToolsById.classList.toggle('hidden', viewId !== 'reader');
        if (writerTools) writerTools.classList.toggle('hidden', viewId !== 'writer');
        if (flashcardTools) flashcardTools.classList.toggle('hidden', viewId !== 'flashcards');

        const viewLabel = document.getElementById('current-view-label');
        if (viewLabel) {
            const labels = { reader: 'Reader Mode', writer: 'Writer Mode', flashcards: 'Flashcards' };
            viewLabel.textContent = labels[viewId] || 'Reader Mode';
        }
    }

    window.DA_switchView = switchView;

    navBtns.forEach(btn => {
        btn.addEventListener('click', e => {
            const viewId = e.currentTarget.getAttribute('data-view');
            if (viewId) switchView(viewId);
        });
    });

    // Keyboard shortcuts for view switching
    document.addEventListener('keydown', e => {
        if (e.altKey) {
            if (e.key === '1') switchView('reader');
            if (e.key === '2') switchView('writer');
            if (e.key === '3') switchView('flashcards');
        }
    });


    // Toast notifications — brief, calm feedback with fade-out (XSS-safe DOM construction)
    window.showToast = function(message, icon = '✓') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.setAttribute('role', 'status');
        
        const iconSpan = document.createElement('span');
        iconSpan.style.fontSize = '1.1rem';
        iconSpan.textContent = String(icon || '✓');

        const msgSpan = document.createElement('span');
        msgSpan.textContent = String(message || '');

        toast.appendChild(iconSpan);
        toast.appendChild(msgSpan);
        container.appendChild(toast);
        setTimeout(() => {
            toast.classList.add('toast-fade-out');
            toast.addEventListener('animationend', () => toast.remove(), { once: true });
        }, 2800);
    };


    // =========================================================================
    // SETTINGS MODAL
    // =========================================================================
    const settingsBtn = document.getElementById('toggle-settings') || document.getElementById('btn-settings');
    const settingsModal = document.getElementById('settings-modal');
    const closeSettingsBtn = document.getElementById('close-settings-modal');
    const saveSettingsBtn = document.getElementById('btn-save-settings');
    const resetSettingsBtn = document.getElementById('btn-reset-settings');

    const DEFAULT_SETTINGS = {
        fontFamily: 'OpenDyslexic',
        fontSize: '20px',
        lineHeight: '2.0',
        letterSpacing: true,
        tintOverlay: 'blue',
        highContrast: false,
        bionicReading: false,
        rulerType: 'mask',
        syllables: false,
        autoScroll: true,
        wordFocusBox: true
    };

    function loadSettings() {
        try {
            const saved = JSON.parse(localStorage.getItem('da_settings') || 'null');
            if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
                return { ...DEFAULT_SETTINGS };
            }
            return {
                ...DEFAULT_SETTINGS,
                fontFamily: ['OpenDyslexic', 'Lexend', 'Comic', 'Ransom', 'System'].includes(saved.fontFamily) ? saved.fontFamily : DEFAULT_SETTINGS.fontFamily,
                fontSize: ['16px', '18px', '20px', '24px', '28px'].includes(saved.fontSize) ? saved.fontSize : DEFAULT_SETTINGS.fontSize,
                lineHeight: ['1.6', '2.0', '2.4'].includes(saved.lineHeight) ? saved.lineHeight : DEFAULT_SETTINGS.lineHeight,
                letterSpacing: Boolean(saved.letterSpacing),
                tintOverlay: ['dark', 'cream', 'peach', 'mint', 'blue', 'lavender', 'rose', 'amber', 'none'].includes(saved.tintOverlay) ? saved.tintOverlay : DEFAULT_SETTINGS.tintOverlay,
                highContrast: Boolean(saved.highContrast),
                bionicReading: Boolean(saved.bionicReading),
                rulerType: ['mask', 'line'].includes(saved.rulerType) ? saved.rulerType : DEFAULT_SETTINGS.rulerType,
                syllables: Boolean(saved.syllables),
                autoScroll: Boolean(saved.autoScroll),
                wordFocusBox: saved.wordFocusBox !== undefined ? Boolean(saved.wordFocusBox) : true
            };
        } catch (error) {
            console.warn('Saved settings were invalid; using defaults.', error);
            return { ...DEFAULT_SETTINGS };
        }
    }

    function saveSettings(settings) {
        try {
            localStorage.setItem('da_settings', JSON.stringify(settings));
        } catch (error) {
            window.showToast('Settings could not be saved in this browser.', '⚠');
        }
    }

    function applySettings(settings) {
        const readerContent = document.getElementById('reader-content');
        const writerEditor = document.getElementById('writer-editor') || document.getElementById('editor-content');

        // Font family
        const fontMap = {
            'OpenDyslexic': "'OpenDyslexic', Arial, sans-serif",
            'Lexend': "'Lexend', sans-serif",
            'Comic': "'Comic Sans MS', 'Comic Sans', cursive",
            'Ransom': "'Ransom Note', 'OpenDyslexic', sans-serif",
            'System': "system-ui, -apple-system, sans-serif"
        };
        const chosenFont = fontMap[settings.fontFamily] || fontMap['OpenDyslexic'];
        if (readerContent) readerContent.style.fontFamily = chosenFont;
        if (writerEditor) writerEditor.style.fontFamily = chosenFont;

        // Font size
        if (readerContent) readerContent.style.fontSize = settings.fontSize;
        if (writerEditor) writerEditor.style.fontSize = settings.fontSize;

        // Line height
        if (readerContent) readerContent.style.lineHeight = settings.lineHeight;
        if (writerEditor) writerEditor.style.lineHeight = settings.lineHeight;

        // Letter spacing
        const lsVal = settings.letterSpacing ? '0.08em' : 'normal';
        const wsVal = settings.letterSpacing ? '0.18em' : 'normal';
        if (readerContent) {
            readerContent.style.letterSpacing = lsVal;
            readerContent.style.wordSpacing = wsVal;
        }
        if (writerEditor) {
            writerEditor.style.letterSpacing = lsVal;
            writerEditor.style.wordSpacing = wsVal;
        }

        // Tint overlay (apply to workspace body, reader-content, reader-container, and writer-container)
        const tintTargets = [
            document.body,
            readerContent,
            document.querySelector('.reader-container'),
            document.querySelector('.writer-container')
        ];
        tintTargets.forEach(el => {
            if (!el) return;
            el.className = el.className.replace(/\btint-\S+/g, '').trim();
            if (settings.tintOverlay && settings.tintOverlay !== 'none') {
                el.classList.add(`tint-${settings.tintOverlay}`);
            } else if (el === document.body) {
                el.classList.add('tint-none');
            }
        });
        document.querySelectorAll('.swatch-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tint === settings.tintOverlay);
        });

        // High contrast
        if (settings.highContrast) {
            document.documentElement.classList.add('high-contrast-mode');
        } else {
            document.documentElement.classList.remove('high-contrast-mode');
        }

        // Word Tracking Box UI Sync
        const wordBoxBtn = document.getElementById('tool-word-box');
        if (wordBoxBtn) {
            const isBoxOn = settings.wordFocusBox !== false;
            wordBoxBtn.classList.toggle('active', isBoxOn);
            const label = wordBoxBtn.querySelector('.word-box-label');
            if (label) label.textContent = isBoxOn ? 'Box: ON' : 'Box: OFF';
        }
        const activeHighlightedWord = document.querySelector('.tts-word.tts-highlight');
        if (activeHighlightedWord) {
            if (settings.wordFocusBox !== false) {
                activeHighlightedWord.classList.add('tts-word-boxed');
            } else {
                activeHighlightedWord.classList.remove('tts-word-boxed');
            }
        }

        // Store settings globally for other modules
        window.DA_SETTINGS = settings;
        document.dispatchEvent(new CustomEvent('da:settingsChanged', { detail: settings }));
    }

    window.DA_loadSettings = loadSettings;
    window.DA_applySettings = function(patch) {
        const current = window.DA_SETTINGS || loadSettings();
        const merged = { ...current, ...(patch && typeof patch === 'object' ? patch : {}) };
        saveSettings(merged);
        applySettings(merged);
        populateSettingsUI(merged);
        return merged;
    };

    // Connect toolbar Word Tracking Box button
    const toolWordBox = document.getElementById('tool-word-box');
    if (toolWordBox) {
        toolWordBox.addEventListener('click', () => {
            const currentSettings = window.DA_SETTINGS || loadSettings();
            currentSettings.wordFocusBox = !(currentSettings.wordFocusBox !== false);
            saveSettings(currentSettings);
            applySettings(currentSettings);
            populateSettingsUI(currentSettings);
        });
    }

    // Real-time coordinates HUD tracker
    const coordX = document.getElementById('coord-x');
    const coordY = document.getElementById('coord-y');
    if (coordX && coordY) {
        window.addEventListener('pointermove', e => {
            coordX.textContent = ((e.clientX / window.innerWidth) * 100).toFixed(2);
            coordY.textContent = ((e.clientY / window.innerHeight) * 100).toFixed(2);
        }, { passive: true });
    }

    function populateSettingsUI(settings) {
        const els = {
            fontFamily: document.getElementById('setting-font-family'),
            fontSize: document.getElementById('setting-font-size'),
            lineHeight: document.getElementById('setting-line-height'),
            letterSpacing: document.getElementById('setting-letter-spacing'),
            tintOverlay: document.getElementById('setting-tint-overlay'),
            highContrast: document.getElementById('setting-high-contrast'),
            bionicReading: document.getElementById('setting-bionic-reading'),
            rulerType: document.getElementById('setting-ruler-type'),
            syllables: document.getElementById('setting-syllables'),
            autoScroll: document.getElementById('setting-auto-scroll'),
            wordFocusBox: document.getElementById('setting-word-box')
        };
        if (els.fontFamily) els.fontFamily.value = settings.fontFamily;
        if (els.fontSize) els.fontSize.value = settings.fontSize;
        if (els.lineHeight) els.lineHeight.value = settings.lineHeight;
        if (els.letterSpacing) els.letterSpacing.checked = settings.letterSpacing;
        if (els.tintOverlay) els.tintOverlay.value = settings.tintOverlay;
        if (els.highContrast) els.highContrast.checked = settings.highContrast;
        if (els.bionicReading) els.bionicReading.checked = settings.bionicReading;
        if (els.rulerType) els.rulerType.value = settings.rulerType;
        if (els.syllables) els.syllables.checked = settings.syllables;
        if (els.autoScroll) els.autoScroll.checked = settings.autoScroll;
        if (els.wordFocusBox) els.wordFocusBox.checked = settings.wordFocusBox !== false;
    }

    function collectSettingsFromUI() {
        return {
            fontFamily: document.getElementById('setting-font-family')?.value || 'OpenDyslexic',
            fontSize: document.getElementById('setting-font-size')?.value || '20px',
            lineHeight: document.getElementById('setting-line-height')?.value || '2.0',
            letterSpacing: document.getElementById('setting-letter-spacing')?.checked ?? true,
            tintOverlay: document.getElementById('setting-tint-overlay')?.value || 'cream',
            highContrast: document.getElementById('setting-high-contrast')?.checked ?? false,
            bionicReading: document.getElementById('setting-bionic-reading')?.checked ?? false,
            rulerType: document.getElementById('setting-ruler-type')?.value || 'mask',
            syllables: document.getElementById('setting-syllables')?.checked ?? false,
            autoScroll: document.getElementById('setting-auto-scroll')?.checked ?? true,
            wordFocusBox: document.getElementById('setting-word-box')?.checked ?? true
        };
    }

    // Open settings modal
    if (settingsBtn) {
        settingsBtn.addEventListener('click', () => {
            const settings = loadSettings();
            populateSettingsUI(settings);
            settingsModal.classList.remove('hidden');
        });
    }

    function closeSettings() {
        settingsModal.classList.add('hidden');
    }

    if (closeSettingsBtn) closeSettingsBtn.addEventListener('click', closeSettings);

    if (settingsModal) {
        settingsModal.addEventListener('click', e => {
            if (e.target === settingsModal) closeSettings();
        });
    }

    if (saveSettingsBtn) {
        saveSettingsBtn.addEventListener('click', () => {
            const settings = collectSettingsFromUI();
            saveSettings(settings);
            applySettings(settings);
            closeSettings();
            window.showToast('Settings saved!', '✓');
        });
    }

    if (resetSettingsBtn) {
        resetSettingsBtn.addEventListener('click', () => {
            saveSettings(DEFAULT_SETTINGS);
            populateSettingsUI(DEFAULT_SETTINGS);
            applySettings(DEFAULT_SETTINGS);
            window.showToast('Settings reset to defaults.', '↺');
        });
    }

    // Apply settings on load
    const initialSettings = loadSettings();

    // Check URL parameters (e.g. from landing page navigation)
    const urlParams = new URLSearchParams(window.location.search);
    const paramView = urlParams.get('view');
    const paramTint = urlParams.get('tint');
    const paramTts = urlParams.get('tts');

    // Only apply URL tint if user hasn't already completed the personalization quiz
    let quizCompleted = false;
    try {
        quizCompleted = localStorage.getItem('da_quiz_completed') === 'true';
    } catch { /* ignore */ }

    if (paramTint && !quizCompleted) {
        const validTints = ['dark', 'cream', 'peach', 'mint', 'sage', 'blue', 'lavender', 'rose', 'amber'];
        const resolvedTint = paramTint === 'sage' ? 'mint' : paramTint;
        if (validTints.includes(resolvedTint)) {
            initialSettings.tintOverlay = resolvedTint;
            saveSettings(initialSettings);
        }
    }

    applySettings(initialSettings);

    if (paramView && ['reader', 'writer', 'flashcards'].includes(paramView)) {
        switchView(paramView);
    }

    if (paramTts === '1') {
        window.setTimeout(() => {
            const btnPlay = document.getElementById('tts-play');
            if (btnPlay) btnPlay.click();
        }, 500);
    }


    // =========================================================================
    // PASTE TEXT MODAL
    // =========================================================================
    const pasteModal = document.getElementById('paste-modal');
    const openPasteBtn = document.getElementById('btn-paste-modal');
    const closePasteBtn = document.getElementById('close-paste-modal');
    const cancelPasteBtn = document.getElementById('cancel-paste-btn');
    const submitPasteBtn = document.getElementById('submit-paste-btn');
    const pasteTextarea = document.getElementById('paste-textarea');

    function openPasteModal() {
        if (pasteModal) {
            pasteModal.classList.remove('hidden');
            if (pasteTextarea) pasteTextarea.focus();
        }
    }

    function closePasteModal() {
        if (pasteModal) pasteModal.classList.add('hidden');
    }

    if (openPasteBtn) openPasteBtn.addEventListener('click', openPasteModal);
    if (closePasteBtn) closePasteBtn.addEventListener('click', closePasteModal);
    if (cancelPasteBtn) cancelPasteBtn.addEventListener('click', closePasteModal);

    if (pasteModal) {
        pasteModal.addEventListener('click', e => {
            if (e.target === pasteModal) closePasteModal();
        });
    }

    if (submitPasteBtn) {
        submitPasteBtn.addEventListener('click', () => {
            const text = pasteTextarea?.value?.trim();
            if (!text) {
                showToast('Please paste some text first.', '⚠');
                return;
            }
            closePasteModal();
            // Dispatch a custom event for reader.js to handle
            document.dispatchEvent(new CustomEvent('da:loadText', { detail: { text } }));
            switchView('reader');
        });
    }

    // Expose openPasteModal globally
    window.openPasteModal = openPasteModal;


    // =========================================================================
    // GLOBAL ESCAPE KEY HANDLER
    // =========================================================================
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            if (settingsModal && !settingsModal.classList.contains('hidden')) closeSettings();
            if (pasteModal && !pasteModal.classList.contains('hidden')) closePasteModal();
            const trustModal = document.getElementById('trust-modal');
            if (trustModal && !trustModal.classList.contains('hidden')) trustModal.classList.add('hidden');
            const progressModal = document.getElementById('progress-modal');
            if (progressModal && !progressModal.classList.contains('hidden')) progressModal.classList.add('hidden');
            const shareModal = document.getElementById('share-modal');
            if (shareModal && !shareModal.classList.contains('hidden')) shareModal.classList.add('hidden');
        }
    });

    // =========================================================================
    // SYNC second file-upload-empty button
    // =========================================================================
    const fileUploadEmpty = document.getElementById('file-upload-empty');
    const fileUploadMain = document.getElementById('file-upload');

    if (fileUploadEmpty && fileUploadMain) {
        fileUploadEmpty.addEventListener('change', e => {
            // Clone event to main input so reader.js handles it
            const files = e.target.files;
            if (!files || files.length === 0) return;
            const file = files[0];
            document.dispatchEvent(new CustomEvent('da:loadFile', { detail: { file } }));
            fileUploadEmpty.value = '';
        });
    }

    // =========================================================================
    // TRUST & EDUCATOR HUB CONTROLLER
    // =========================================================================
    const trustModal = document.getElementById('trust-modal');
    const openTrustBtn = document.getElementById('btn-trust-hub');
    const closeTrustBtn = document.getElementById('close-trust-modal');

    function openTrustModal() {
        if (trustModal) trustModal.classList.remove('hidden');
    }
    function closeTrustModal() {
        if (trustModal) trustModal.classList.add('hidden');
    }

    if (openTrustBtn) openTrustBtn.addEventListener('click', openTrustModal);
    if (closeTrustBtn) closeTrustBtn.addEventListener('click', closeTrustModal);
    if (trustModal) {
        trustModal.addEventListener('click', e => {
            if (e.target === trustModal) closeTrustModal();
        });
    }

    // Tab switching inside Trust modal
    const trustTabBtns = document.querySelectorAll('.trust-tab-btn');
    const trustTabPanels = document.querySelectorAll('.trust-tab-panel');
    trustTabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            trustTabBtns.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-selected', 'false');
            });
            trustTabPanels.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            btn.setAttribute('aria-selected', 'true');
            const targetPanel = document.getElementById(`tab-panel-${tabId}`);
            if (targetPanel) targetPanel.classList.add('active');
        });
    });

    // Wire WorkspaceApp toolbar controls (Upload, Paste, Font, Size, Spacing, Overlay, Line Height)
    const btnUpload = document.getElementById('btn-upload');
    const fileInputHidden = document.getElementById('file-input');
    if (btnUpload && fileInputHidden) {
        btnUpload.addEventListener('click', () => fileInputHidden.click());
    }
    const btnPasteToolbar = document.getElementById('btn-paste');
    if (btnPasteToolbar) {
        btnPasteToolbar.addEventListener('click', openPasteModal);
    }

    const fontSelectEl = document.getElementById('font-select');
    if (fontSelectEl) {
        fontSelectEl.addEventListener('change', () => {
            const map = { OpenDyslexic: 'OpenDyslexic', Lexend: 'Lexend', RansomNote: 'Ransom', Arial: 'System', Verdana: 'Comic', Georgia: 'System' };
            window.DA_applySettings({ fontFamily: map[fontSelectEl.value] || 'OpenDyslexic' });
        });
    }
    const fontSizeSelectEl = document.getElementById('font-size-select');
    if (fontSizeSelectEl) {
        fontSizeSelectEl.addEventListener('change', () => {
            window.DA_applySettings({ fontSize: `${fontSizeSelectEl.value}px` });
        });
    }
    const spacingSelectEl = document.getElementById('spacing-select');
    if (spacingSelectEl) {
        spacingSelectEl.addEventListener('change', () => {
            window.DA_applySettings({ letterSpacing: spacingSelectEl.value !== '0' });
        });
    }
    const colorOverlaySelectEl = document.getElementById('color-overlay-select');
    if (colorOverlaySelectEl) {
        colorOverlaySelectEl.addEventListener('change', () => {
            const val = colorOverlaySelectEl.value === 'sage' ? 'mint' : colorOverlaySelectEl.value;
            window.DA_applySettings({ tintOverlay: val });
        });
    }
    const lineHeightSelectEl = document.getElementById('line-height-select');
    if (lineHeightSelectEl) {
        lineHeightSelectEl.addEventListener('change', () => {
            window.DA_applySettings({ lineHeight: lineHeightSelectEl.value });
        });
    }

    // =========================================================================
    // FLASHCARD VAULT CONTROLLER (for React WorkspaceApp.jsx DOM IDs)
    // =========================================================================
    const fcGrid = document.getElementById('fc-grid');
    if (fcGrid && !document.getElementById('fc-add')) {
        const fcDeckInfo = document.getElementById('fc-deck-info');
        const fcEmptyState = document.getElementById('fc-empty-state');
        const fcFilter = document.getElementById('fc-filter');
        const addCardModal = document.getElementById('add-card-modal');
        const btnAddCard = document.getElementById('btn-add-card');
        const closeAddCard = document.getElementById('close-add-card-modal');
        const cancelAddCard = document.getElementById('cancel-add-card-btn');
        const submitAddCard = document.getElementById('submit-add-card-btn');
        const newFrontInput = document.getElementById('new-card-front');
        const newBackInput = document.getElementById('new-card-back');
        const newCatInput = document.getElementById('new-card-category');
        const btnResetSrs = document.getElementById('btn-reset-srs');
        const btnExportCards = document.getElementById('btn-export-cards');

        const readDeck = () => {
            try {
                const a = JSON.parse(localStorage.getItem('da_flashcards') || '[]');
                if (Array.isArray(a) && a.length > 0) return a;
                const b = JSON.parse(localStorage.getItem('dyslexia_flashcards') || '[]');
                return Array.isArray(b) ? b : [];
            } catch {
                return [];
            }
        };

        let deck = readDeck();
        const saveDeck = () => {
            try {
                localStorage.setItem('da_flashcards', JSON.stringify(deck));
                localStorage.setItem('dyslexia_flashcards', JSON.stringify(deck));
            } catch { /* ignore */ }
            window.DA_AuthSync?.scheduleSync?.();
        };

        window.DA_getFlashcards = () => deck.slice();

        const renderDeck = () => {
            const filterVal = fcFilter?.value || 'all';
            const visible = deck.filter((c) => {
                const lvl = Number(c.srsLevel || 0);
                if (filterVal === 'new') return lvl === 0;
                if (filterVal === 'learning') return lvl >= 1 && lvl <= 2;
                if (filterVal === 'review') return lvl >= 3;
                return true;
            });

            if (fcDeckInfo) {
                fcDeckInfo.textContent = `${deck.length} ${deck.length === 1 ? 'card' : 'cards'} · Spaced repetition active`;
            }
            fcGrid.innerHTML = '';

            if (visible.length === 0) {
                fcEmptyState?.classList.remove('hidden');
                return;
            }
            fcEmptyState?.classList.add('hidden');

            visible.forEach((card) => {
                const idx = deck.indexOf(card);
                const el = document.createElement('div');
                el.className = 'fc-vault-card';
                el.setAttribute('role', 'button');
                el.setAttribute('tabindex', '0');
                el.setAttribute('aria-label', `Flashcard: ${card.front}. Click to flip.`);

                let flipped = false;
                const badge = document.createElement('span');
                badge.className = 'fc-card-label';
                badge.textContent = card.category || 'FRONT';

                const text = document.createElement('p');
                text.className = 'fc-vault-text';
                text.textContent = card.front;

                const footer = document.createElement('div');
                footer.className = 'fc-vault-footer';
                const hint = document.createElement('span');
                hint.textContent = 'Click to flip';
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'fc-vault-del';
                delBtn.textContent = 'Delete';
                delBtn.setAttribute('aria-label', `Delete card ${card.front}`);
                delBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    deck.splice(idx, 1);
                    saveDeck();
                    renderDeck();
                    window.showToast?.('Card removed', '🗑');
                });
                footer.appendChild(hint);
                footer.appendChild(delBtn);

                const toggleFlip = () => {
                    flipped = !flipped;
                    badge.textContent = flipped ? 'BACK' : (card.category || 'FRONT');
                    text.textContent = flipped ? card.back : card.front;
                    hint.textContent = flipped ? 'Click to see front' : 'Click to flip';
                    el.classList.toggle('is-flipped', flipped);
                };
                el.addEventListener('click', toggleFlip);
                el.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        toggleFlip();
                    }
                });

                el.appendChild(badge);
                el.appendChild(text);
                el.appendChild(footer);
                fcGrid.appendChild(el);
            });
        };

        const addCardToDeck = (front, back, category = 'Practice') => {
            const f = String(front || '').trim();
            const b = String(back || '').trim();
            if (!f || !b) return false;
            if (deck.some((c) => String(c.front || '').toLowerCase() === f.toLowerCase())) {
                return false;
            }
            deck.unshift({
                id: `fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                front: f,
                back: b,
                category: String(category || 'Practice').trim() || 'Practice',
                srsLevel: 0,
                nextReview: Date.now()
            });
            saveDeck();
            renderDeck();
            return true;
        };

        window.addEventListener('add-flashcard', (e) => {
            const d = e?.detail;
            if (d && d.front && d.back) {
                addCardToDeck(d.front, d.back, d.category || 'Focus Pair');
            }
        });

        const openAddModal = () => {
            if (!addCardModal) return;
            addCardModal.classList.remove('hidden');
            newFrontInput?.focus();
        };
        const closeAddModal = () => addCardModal?.classList.add('hidden');

        btnAddCard?.addEventListener('click', openAddModal);
        closeAddCard?.addEventListener('click', closeAddModal);
        cancelAddCard?.addEventListener('click', closeAddModal);
        submitAddCard?.addEventListener('click', () => {
            const added = addCardToDeck(newFrontInput?.value, newBackInput?.value, newCatInput?.value);
            if (!added) {
                window.showToast?.('Please enter both front and back text.', '⚠');
                return;
            }
            if (newFrontInput) newFrontInput.value = '';
            if (newBackInput) newBackInput.value = '';
            if (newCatInput) newCatInput.value = '';
            closeAddModal();
            window.showToast?.('Flashcard added!', '🃏');
        });
        fcFilter?.addEventListener('change', renderDeck);
        btnResetSrs?.addEventListener('click', () => {
            deck = deck.map((c) => ({ ...c, srsLevel: 0, nextReview: Date.now() }));
            saveDeck();
            renderDeck();
            window.showToast?.('Review schedule reset.', '↺');
        });
        btnExportCards?.addEventListener('click', () => {
            const csv = ['front,back,category']
                .concat(deck.map((c) => `"${String(c.front).replace(/"/g, '""')}","${String(c.back).replace(/"/g, '""')}","${String(c.category || '').replace(/"/g, '""')}"`))
                .join('\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'dyslexia-flashcards.csv';
            a.click();
            URL.revokeObjectURL(url);
        });

        // If user has quiz confusions & empty deck, seed helpful starter cards immediately
        if (deck.length === 0 && window.DA_Profile?.seedTargetedFlashcards) {
            window.DA_Profile.seedTargetedFlashcards();
        }
        renderDeck();
    }
}

window.__DA_reinit = () => {
    window.__DA_APP_INITIALIZED = false;
    initDyslexiaApp();
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDyslexiaApp);
} else {
    initDyslexiaApp();
}
