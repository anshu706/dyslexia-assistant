/**
 * Dyslexia Assistant - Lexi Workspace AI Agent
 * Calls the built-in server-side AI endpoint (POST /api/ai/chat) so users
 * never have to provide or manage an API key.
 * Falls back cleanly to the offline workspace command engine when unavailable.
 */

(function () {
    'use strict';

    // =========================================================================
    // STATE & CONFIGURATION
    // =========================================================================
    const AI_ENDPOINT = '/api/ai/chat';
    const STORAGE_KEY_VOICE_MODE = 'da_lexi_voice_mode';
    const STORAGE_KEY_MUTED = 'da_lexi_muted';

    const state = {
        voiceMode: localStorage.getItem(STORAGE_KEY_VOICE_MODE) !== 'false',
        isMuted: localStorage.getItem(STORAGE_KEY_MUTED) === 'true',
        isListening: false,
        isSpeaking: false,
        isOpen: false,
        history: [], // { role: 'user' | 'model', text: string }
        recognition: null,
        synth: window.speechSynthesis || null,
        currentUtterance: null
    };

    // =========================================================================
    // SYSTEM INSTRUCTIONS FOR LEXI WORKSPACE AGENT
    // =========================================================================
    const SYSTEM_INSTRUCTION = `You are Lexi, an empathetic, encouraging AI cognitive coach and full-workspace assistant built into Dyslexia Assistant.
You have tools to directly control the entire workspace:
- Navigation: switch between Reader, Writer, and Flashcards views, or open Progress, Share, Settings, and Trust Hub modals.
- Reader: load text or sample story, simplify text, toggle Bionic Reading, Syllable Dots, Reading Ruler, Word Box, look up tricky words, and start/pause/stop Read Aloud (TTS).
- Writer & Docs: insert, append, or replace text in the Writer, create/open/list documents, and gently review spelling/clarity.
- Flashcards: create flashcards (single or multiple from tricky words) and launch Study Mode.
- Settings & Audio: change font (OpenDyslexic, Lexend, Comic, Ransom, System), font size, line height, letter spacing, color tint overlay (dark, cream, peach, mint, blue, lavender, rose, amber, none), high contrast mode, and focus background audio (brown noise, pink noise, rain, off).

Strict Rules for Lexi:
1. When the user asks you to perform a workspace action (change font/tint, switch views, simplify, make flashcards, read aloud, write/insert text, etc.), ALWAYS call the appropriate tool(s) immediately instead of only describing how to click buttons.
2. Keep replies clear, concise, and dyslexia-friendly: 1-3 sentences per paragraph, plain English, and bullet points for lists.
3. When explaining tricky words, include syllable dots (e.g. syl·la·ble) and a friendly memory trick.
4. Never shame or criticize spelling; praise ideas first, then gently offer improvements.
5. End with a brief, helpful next step when appropriate.`;

    // =========================================================================
    // WORKSPACE CONTEXT HELPERS
    // =========================================================================
    function getActiveView() {
        const readerView = document.getElementById('view-reader') || document.getElementById('panel-reader');
        const writerView = document.getElementById('view-writer') || document.getElementById('panel-writer');
        const cardsView = document.getElementById('view-flashcards') || document.getElementById('panel-flashcards');

        if (writerView && (writerView.classList.contains('active') || !writerView.classList.contains('hidden'))) {
            return 'writer';
        }
        if (cardsView && (cardsView.classList.contains('active') || !cardsView.classList.contains('hidden'))) {
            return 'flashcards';
        }
        if (readerView && (readerView.classList.contains('active') || !readerView.classList.contains('hidden'))) {
            return 'reader';
        }
        return 'reader';
    }

    function getReaderText() {
        const sel = window.getSelection()?.toString().trim();
        if (sel) return { text: sel, isSelection: true };
        const saved = safeJsonParse(localStorage.getItem('da_last_document'), null);
        if (saved?.text) return { text: saved.text, title: saved.title || 'Reader Document', isSelection: false };
        const docBody = document.getElementById('document-body') || document.getElementById('reader-content');
        const domText = docBody && !docBody.classList.contains('empty') ? (docBody.innerText || '').trim() : '';
        return { text: domText, title: 'Reader Document', isSelection: false };
    }

    function getWriterElement() {
        return document.getElementById('writer-editor') || document.getElementById('editor-content');
    }

    function getWriterText() {
        const editor = getWriterElement();
        if (!editor) return '';
        return (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT')
            ? editor.value
            : (editor.innerText || '');
    }

    function safeJsonParse(raw, fallback) {
        if (!raw) return fallback;
        try {
            return JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    function switchWorkspaceView(viewId) {
        if (typeof window.DA_switchView === 'function') {
            window.DA_switchView(viewId);
            return true;
        }
        const btn = document.querySelector(`.sidebar-nav .nav-btn[data-view="${viewId}"]`);
        if (btn) {
            btn.click();
            return true;
        }
        return false;
    }

    // =========================================================================
    // WORKSPACE TOOLS REGISTRY
    // =========================================================================
    const WORKSPACE_TOOLS = {
        get_workspace_state: {
            description: 'Read the current state of the entire workspace: active view, reader document excerpt, writer draft excerpt, flashcard counts, display settings, focus audio, and reading stats.',
            parameters: { type: 'object', properties: {} },
            execute() {
                const view = getActiveView();
                const reader = getReaderText();
                const writerText = getWriterText();
                const cards = safeJsonParse(localStorage.getItem('dyslexia_flashcards'), []);
                const now = Date.now();
                const dueCount = Array.isArray(cards) ? cards.filter(c => (c.nextReview || 0) <= now).length : 0;
                const stats = window.DA_Stats?.getStats ? window.DA_Stats.getStats() : null;
                const profile = window.DA_Profile?.getProfile ? window.DA_Profile.getProfile() : null;

                return {
                    ok: true,
                    summary: 'Read workspace state',
                    data: {
                        activeView: view,
                        reader: {
                            title: reader.title || document.getElementById('doc-title-display')?.textContent || 'None',
                            wordCount: reader.text ? reader.text.trim().split(/\s+/).length : 0,
                            excerpt: reader.text ? reader.text.substring(0, 1500) : ''
                        },
                        writer: {
                            wordCount: writerText.trim() ? writerText.trim().split(/\s+/).length : 0,
                            excerpt: writerText.substring(0, 1500)
                        },
                        flashcards: {
                            total: Array.isArray(cards) ? cards.length : 0,
                            due: dueCount
                        },
                        settings: window.DA_SETTINGS || {},
                        focusAudio: window.DA_Audio?.getCurrentType ? window.DA_Audio.getCurrentType() : 'off',
                        stats,
                        profileRecommendations: profile && window.DA_Profile?.getRecommendations ? window.DA_Profile.getRecommendations() : null
                    }
                };
            }
        },

        switch_view: {
            description: 'Switch the active workspace view between reader, writer, and flashcards.',
            parameters: {
                type: 'object',
                properties: {
                    view: { type: 'string', enum: ['reader', 'writer', 'flashcards'], description: 'Target workspace view.' }
                },
                required: ['view']
            },
            execute(args) {
                const view = ['reader', 'writer', 'flashcards'].includes(args?.view) ? args.view : 'reader';
                const ok = switchWorkspaceView(view);
                const labels = { reader: 'Reader', writer: 'Writer', flashcards: 'Flashcards' };
                return { ok, summary: `Switched to ${labels[view]}`, data: { view } };
            }
        },

        reader_load_text: {
            description: 'Load custom text into the Reader view and switch to Reader.',
            parameters: {
                type: 'object',
                properties: {
                    text: { type: 'string', description: 'The text content to load into the Reader.' },
                    title: { type: 'string', description: 'Optional document title.' }
                },
                required: ['text']
            },
            execute(args) {
                const text = String(args?.text || '').trim();
                if (!text) return { ok: false, summary: 'No text provided', data: { error: 'Empty text' } };
                const title = String(args?.title || 'Lexi Reading Note').trim();
                document.dispatchEvent(new CustomEvent('da:loadText', { detail: { text, title } }));
                switchWorkspaceView('reader');
                return { ok: true, summary: `Loaded "${title}" into Reader`, data: { title, wordCount: text.split(/\s+/).length } };
            }
        },

        reader_load_sample: {
            description: 'Load the built-in sample story ("The Secret Garden") into the Reader.',
            parameters: { type: 'object', properties: {} },
            execute() {
                switchWorkspaceView('reader');
                const btn = document.getElementById('btn-load-sample') || document.getElementById('btn-load-sample-inline');
                if (btn) {
                    btn.click();
                    return { ok: true, summary: 'Loaded sample story in Reader', data: { loaded: true } };
                }
                return { ok: false, summary: 'Sample button not available', data: { error: 'Sample button not found' } };
            }
        },

        reader_simplify: {
            description: 'Simplify the current Reader document into plain, dyslexia-friendly language and render it in the Reader.',
            parameters: { type: 'object', properties: {} },
            execute() {
                const reader = getReaderText();
                if (!reader.text) {
                    return { ok: false, summary: 'No document in Reader to simplify', data: { error: 'Reader is empty' } };
                }
                const btnSimplify = document.getElementById('tool-simplify');
                if (btnSimplify && !btnSimplify.classList.contains('active')) {
                    btnSimplify.click();
                    return { ok: true, summary: 'Simplified Reader text', data: { simplified: true } };
                }
                if (window.DA_Simplifier) {
                    const res = window.DA_Simplifier.simplify(reader.text);
                    document.dispatchEvent(new CustomEvent('da:loadText', {
                        detail: { text: res.text, title: `${reader.title || 'Document'} (Simplified)` }
                    }));
                    switchWorkspaceView('reader');
                    return { ok: true, summary: `Simplified (${res.replacementCount} words, ${res.splitCount} splits)`, data: res };
                }
                return { ok: false, summary: 'Simplifier unavailable', data: { error: 'Simplifier missing' } };
            }
        },

        reader_toggle_feature: {
            description: 'Toggle or set a Reader visual aid: bionic (Bionic Reading), syllables (Syllable Dots), ruler (Reading Ruler), or wordBox (Word Focus Box).',
            parameters: {
                type: 'object',
                properties: {
                    feature: { type: 'string', enum: ['bionic', 'syllables', 'ruler', 'wordBox'], description: 'Which Reader feature to control.' },
                    enabled: { type: 'boolean', description: 'Desired state (true = on, false = off). Omit to toggle.' }
                },
                required: ['feature']
            },
            execute(args) {
                const feature = args?.feature;
                if (feature === 'wordBox') {
                    const current = window.DA_SETTINGS?.wordFocusBox !== false;
                    const next = typeof args?.enabled === 'boolean' ? args.enabled : !current;
                    if (typeof window.DA_applySettings === 'function') {
                        window.DA_applySettings({ wordFocusBox: next });
                        return { ok: true, summary: `Word Box ${next ? 'ON' : 'OFF'}`, data: { feature, enabled: next } };
                    }
                }
                const btnMap = {
                    bionic: document.getElementById('tool-bionic') || document.getElementById('btn-bionic'),
                    syllables: document.getElementById('tool-syllables'),
                    ruler: document.getElementById('tool-ruler') || document.getElementById('btn-line-guide'),
                    wordBox: document.getElementById('tool-word-box') || document.getElementById('btn-word-box')
                };
                const btn = btnMap[feature];
                if (!btn) return { ok: false, summary: `${feature} control not found`, data: { error: 'Control missing' } };

                const isActive = btn.classList.contains('active');
                if (typeof args?.enabled === 'boolean' && args.enabled === isActive) {
                    return { ok: true, summary: `${feature} already ${isActive ? 'ON' : 'OFF'}`, data: { feature, enabled: isActive } };
                }
                btn.click();
                const nowActive = btn.classList.contains('active');
                return { ok: true, summary: `${feature} ${nowActive ? 'ON' : 'OFF'}`, data: { feature, enabled: nowActive } };
            }
        },

        reader_lookup_word: {
            description: 'Look up a word for its syllables, phonetic pronunciation, and dictionary definition.',
            parameters: {
                type: 'object',
                properties: {
                    word: { type: 'string', description: 'Single English word to look up.' }
                },
                required: ['word']
            },
            async execute(args) {
                const word = String(args?.word || '').replace(/[^a-zA-Z'-]/g, '').toLowerCase();
                if (!word) return { ok: false, summary: 'Invalid word', data: { error: 'Empty word' } };
                if (window.DA_Dictionary?.lookup) {
                    const res = await window.DA_Dictionary.lookup(word);
                    return { ok: true, summary: `Looked up "${word}"`, data: res };
                }
                return { ok: true, summary: `Looked up "${word}"`, data: { word, found: false } };
            }
        },

        tts_control: {
            description: 'Control Text-to-Speech (Read Aloud) in the workspace: play, pause, or stop.',
            parameters: {
                type: 'object',
                properties: {
                    action: { type: 'string', enum: ['play', 'pause', 'stop'], description: 'TTS playback action.' }
                },
                required: ['action']
            },
            execute(args) {
                const action = args?.action || 'play';
                const btnMap = {
                    play: document.getElementById('btn-tts-play'),
                    pause: document.getElementById('btn-tts-pause'),
                    stop: document.getElementById('btn-tts-stop')
                };
                const btn = btnMap[action];
                if (btn) {
                    btn.click();
                    return { ok: true, summary: `Read Aloud: ${action}`, data: { action } };
                }
                if (action === 'stop' && window.speechSynthesis) {
                    window.speechSynthesis.cancel();
                    return { ok: true, summary: 'Stopped Read Aloud', data: { action } };
                }
                return { ok: false, summary: 'TTS control unavailable', data: { error: 'TTS button missing' } };
            }
        },

        writer_set_text: {
            description: 'Insert, append, or replace text in the Writer editor and switch to Writer view.',
            parameters: {
                type: 'object',
                properties: {
                    text: { type: 'string', description: 'Text to write into the Writer.' },
                    mode: { type: 'string', enum: ['append', 'replace'], description: 'Whether to append to the existing draft or replace it. Defaults to append.' }
                },
                required: ['text']
            },
            execute(args) {
                const editor = getWriterElement();
                if (!editor) return { ok: false, summary: 'Writer editor not found', data: { error: 'Missing editor' } };
                const text = String(args?.text || '');
                const mode = args?.mode === 'replace' ? 'replace' : 'append';

                if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
                    editor.value = mode === 'replace' ? text : (editor.value ? `${editor.value}\n\n${text}` : text);
                    editor.dispatchEvent(new Event('input', { bubbles: true }));
                } else {
                    editor.innerText = mode === 'replace' ? text : (editor.innerText ? `${editor.innerText}\n\n${text}` : text);
                }

                switchWorkspaceView('writer');
                window.showToast?.(mode === 'replace' ? 'Updated Writer draft!' : 'Inserted into Writer!', '✍️');
                return { ok: true, summary: mode === 'replace' ? 'Replaced Writer draft' : 'Inserted into Writer', data: { mode, length: text.length } };
            }
        },

        writer_manage_docs: {
            description: 'List saved documents, create a new document, or open an existing document in the Writer.',
            parameters: {
                type: 'object',
                properties: {
                    action: { type: 'string', enum: ['list', 'create', 'open'], description: 'Document management action.' },
                    title: { type: 'string', description: 'Title for creating a new document or finding one to open.' }
                },
                required: ['action']
            },
            execute(args) {
                if (!window.DA_Docs) {
                    return { ok: false, summary: 'Document manager unavailable', data: { error: 'DA_Docs missing' } };
                }
                const action = args?.action || 'list';
                if (action === 'list') {
                    const docs = window.DA_Docs.getDocuments().map(d => ({
                        id: d.id, title: d.title, updatedAt: d.updatedAt, preview: (d.content || '').substring(0, 80)
                    }));
                    return { ok: true, summary: `Found ${docs.length} saved docs`, data: { documents: docs } };
                }
                if (action === 'create') {
                    const doc = window.DA_Docs.createDocument(args?.title || 'Untitled Document');
                    switchWorkspaceView('writer');
                    return { ok: true, summary: `Created "${doc?.title || 'New Doc'}"`, data: { document: doc } };
                }
                if (action === 'open') {
                    const query = String(args?.title || '').toLowerCase();
                    const docs = window.DA_Docs.getDocuments();
                    const match = docs.find(d => d.title.toLowerCase().includes(query));
                    if (!match) return { ok: false, summary: `No doc matching "${args?.title}"`, data: { error: 'Not found' } };
                    window.DA_Docs.openDocument(match.id);
                    switchWorkspaceView('writer');
                    return { ok: true, summary: `Opened "${match.title}"`, data: { document: match } };
                }
                return { ok: false, summary: 'Unknown doc action', data: { error: 'Invalid action' } };
            }
        },

        flashcards_create: {
            description: 'Create one or more flashcards in the Flashcard Vault.',
            parameters: {
                type: 'object',
                properties: {
                    cards: {
                        type: 'array',
                        description: 'Array of flashcards to add.',
                        items: {
                            type: 'object',
                            properties: {
                                front: { type: 'string', description: 'Term, word, or question.' },
                                back: { type: 'string', description: 'Definition, mnemonic, or answer.' }
                            },
                            required: ['front', 'back']
                        }
                    }
                },
                required: ['cards']
            },
            execute(args) {
                const cards = Array.isArray(args?.cards) ? args.cards : [];
                let added = 0;
                for (const card of cards) {
                    const front = String(card?.front || '').trim();
                    const back = String(card?.back || '').trim();
                    if (front && back) {
                        document.dispatchEvent(new CustomEvent('da:addFlashcard', { detail: { front, back } }));
                        added++;
                    }
                }
                if (added === 0) return { ok: false, summary: 'No valid flashcards provided', data: { added: 0 } };
                return { ok: true, summary: `Created ${added} flashcard${added === 1 ? '' : 's'}`, data: { added } };
            }
        },

        flashcards_start_study: {
            description: 'Switch to Flashcards view and launch Study Focus Mode.',
            parameters: { type: 'object', properties: {} },
            execute() {
                switchWorkspaceView('flashcards');
                const studyBtn = document.getElementById('view-mode-study');
                if (studyBtn) {
                    studyBtn.click();
                    return { ok: true, summary: 'Started Flashcard Study Mode', data: { started: true } };
                }
                return { ok: true, summary: 'Opened Flashcards view', data: { started: false } };
            }
        },

        update_settings: {
            description: 'Update workspace reading and accessibility settings: fontFamily, fontSize, lineHeight, letterSpacing, tintOverlay, highContrast, wordFocusBox.',
            parameters: {
                type: 'object',
                properties: {
                    fontFamily: { type: 'string', enum: ['OpenDyslexic', 'Lexend', 'Comic', 'Ransom', 'System'] },
                    fontSize: { type: 'string', enum: ['16px', '18px', '20px', '24px', '28px'] },
                    lineHeight: { type: 'string', enum: ['1.6', '2.0', '2.4'] },
                    letterSpacing: { type: 'boolean' },
                    tintOverlay: { type: 'string', enum: ['dark', 'cream', 'peach', 'mint', 'blue', 'lavender', 'rose', 'amber', 'none'] },
                    highContrast: { type: 'boolean' },
                    wordFocusBox: { type: 'boolean' }
                }
            },
            execute(args) {
                const patch = {};
                if (args?.fontFamily) patch.fontFamily = args.fontFamily;
                if (args?.fontSize) patch.fontSize = args.fontSize;
                if (args?.lineHeight) patch.lineHeight = args.lineHeight;
                if (typeof args?.letterSpacing === 'boolean') patch.letterSpacing = args.letterSpacing;
                if (args?.tintOverlay) patch.tintOverlay = args.tintOverlay;
                if (typeof args?.highContrast === 'boolean') patch.highContrast = args.highContrast;
                if (typeof args?.wordFocusBox === 'boolean') patch.wordFocusBox = args.wordFocusBox;

                if (Object.keys(patch).length === 0) return { ok: false, summary: 'No valid settings provided', data: { error: 'Empty patch' } };
                if (typeof window.DA_applySettings === 'function') {
                    const updated = window.DA_applySettings(patch);
                    const changes = Object.entries(patch).map(([k, v]) => `${k}: ${v}`).join(', ');
                    return { ok: true, summary: `Updated ${changes}`, data: updated };
                }
                return { ok: false, summary: 'Settings controller unavailable', data: { error: 'DA_applySettings missing' } };
            }
        },

        focus_audio_control: {
            description: 'Play or stop calming focus background sound (brown noise, pink noise, gentle rain, or off).',
            parameters: {
                type: 'object',
                properties: {
                    sound: { type: 'string', enum: ['brown', 'pink', 'rain', 'off'], description: 'Soundscape type or off to stop.' }
                },
                required: ['sound']
            },
            execute(args) {
                const sound = args?.sound || 'off';
                if (!window.DA_Audio) return { ok: false, summary: 'Focus Audio unavailable', data: { error: 'DA_Audio missing' } };
                if (sound === 'off') {
                    window.DA_Audio.stop();
                    return { ok: true, summary: 'Focus audio stopped', data: { sound: 'off' } };
                }
                window.DA_Audio.play(sound);
                return { ok: true, summary: `Playing ${sound} focus sound`, data: { sound } };
            }
        },

        open_modal: {
            description: 'Open a workspace modal: progress (Streaks & Badges), share (Teacher/Student Share), settings, or trust (WCAG & Educator Kit).',
            parameters: {
                type: 'object',
                properties: {
                    modal: { type: 'string', enum: ['progress', 'share', 'settings', 'trust'], description: 'Which modal to open.' }
                },
                required: ['modal']
            },
            execute(args) {
                const modal = args?.modal;
                if (modal === 'progress' && window.DA_Stats?.openModal) {
                    window.DA_Stats.openModal();
                    return { ok: true, summary: 'Opened Progress & Streaks', data: { modal } };
                }
                if (modal === 'share' && window.DA_Share?.openModal) {
                    window.DA_Share.openModal();
                    return { ok: true, summary: 'Opened Share Lesson modal', data: { modal } };
                }
                const btnMap = {
                    progress: document.getElementById('btn-view-progress'),
                    share: document.getElementById('btn-share-lesson'),
                    settings: document.getElementById('toggle-settings') || document.getElementById('btn-settings'),
                    trust: document.getElementById('btn-trust-hub')
                };
                const btn = btnMap[modal];
                if (btn) {
                    btn.click();
                    return { ok: true, summary: `Opened ${modal} modal`, data: { modal } };
                }
                return { ok: false, summary: `Could not open ${modal}`, data: { error: 'Modal trigger missing' } };
            }
        }
    };

    function getOpenAITools() {
        return Object.entries(WORKSPACE_TOOLS).map(([name, tool]) => ({
            type: 'function',
            function: {
                name,
                description: tool.description,
                parameters: tool.parameters
            }
        }));
    }

    async function runWorkspaceTool(name, args) {
        const tool = WORKSPACE_TOOLS[name];
        if (!tool) return { ok: false, summary: `Unknown tool: ${name}`, data: { error: 'Unknown tool' } };
        try {
            return await tool.execute(args || {});
        } catch (err) {
            return { ok: false, summary: `Error in ${name}`, data: { error: err.message } };
        }
    }

    // =========================================================================
    // OFFLINE WORKSPACE COMMAND & COGNITIVE ENGINE (Fallback)
    // =========================================================================
    function extractKeywordsForFlashcards(text, limit = 3) {
        const words = (text || '').replace(/[^a-zA-Z\s-]/g, ' ').split(/\s+/).filter(w => w.length >= 6);
        const unique = [...new Set(words.map(w => w.toLowerCase()))].slice(0, limit);
        return unique.map(word => ({
            front: word,
            back: `Practice word (${word.length} letters) — tap Pronounce in Reader to hear it.`
        }));
    }

    async function handleOfflineCognitiveResponse(userPrompt) {
        const lower = userPrompt.toLowerCase().trim();
        const executedActions = [];
        const notes = [];

        const exec = async (toolName, args) => {
            const res = await runWorkspaceTool(toolName, args);
            if (res.ok && res.summary) executedActions.push(res.summary);
            return res;
        };

        if (/\b(go to|open|switch to|show)\s+(the\s+)?(writer|editor|write)\b/.test(lower)) await exec('switch_view', { view: 'writer' });
        else if (/\b(go to|open|switch to|show)\s+(the\s+)?(flashcards|cards)\b/.test(lower)) await exec('switch_view', { view: 'flashcards' });
        else if (/\b(go to|open|switch to|show)\s+(the\s+)?(reader|read)\b/.test(lower)) await exec('switch_view', { view: 'reader' });

        if (/\b(progress|streak|streaks|badges)\b/.test(lower) && /\b(open|show|view|check)\b/.test(lower)) await exec('open_modal', { modal: 'progress' });
        if (/\b(share)\b/.test(lower) && /\b(open|show|lesson|link)\b/.test(lower)) await exec('open_modal', { modal: 'share' });
        if (/\b(trust|wcag|educator)\b/.test(lower) && /\b(open|show|kit)\b/.test(lower)) await exec('open_modal', { modal: 'trust' });
        if (/\b(workspace settings|open settings)\b/.test(lower)) await exec('open_modal', { modal: 'settings' });

        const settingsPatch = {};
        if (lower.includes('opendyslexic')) settingsPatch.fontFamily = 'OpenDyslexic';
        else if (lower.includes('lexend')) settingsPatch.fontFamily = 'Lexend';
        else if (lower.includes('comic')) settingsPatch.fontFamily = 'Comic';
        else if (lower.includes('ransom')) settingsPatch.fontFamily = 'Ransom';
        else if (lower.includes('system font')) settingsPatch.fontFamily = 'System';

        const tintMatch = lower.match(/\b(dark|cream|peach|mint|sage|blue|lavender|rose|amber)\b/);
        if (tintMatch && (lower.includes('tint') || lower.includes('color') || lower.includes('colour') || lower.includes('overlay') || lower.includes('theme') || lower.includes('background'))) {
            settingsPatch.tintOverlay = tintMatch[1] === 'sage' ? 'mint' : tintMatch[1];
        } else if (lower.includes('no tint') || lower.includes('remove tint') || lower.includes('clear tint')) {
            settingsPatch.tintOverlay = 'none';
        }

        const sizeMatch = lower.match(/\b(16|18|20|24|28)\s*px\b/);
        if (sizeMatch) {
            settingsPatch.fontSize = `${sizeMatch[1]}px`;
        } else if (lower.includes('bigger font') || lower.includes('larger font') || lower.includes('increase font')) {
            const cur = window.DA_SETTINGS?.fontSize || '20px';
            const sizes = ['16px', '18px', '20px', '24px', '28px'];
            settingsPatch.fontSize = sizes[Math.min(sizes.length - 1, Math.max(0, sizes.indexOf(cur)) + 1)];
        } else if (lower.includes('smaller font') || lower.includes('decrease font')) {
            const cur = window.DA_SETTINGS?.fontSize || '20px';
            const sizes = ['16px', '18px', '20px', '24px', '28px'];
            settingsPatch.fontSize = sizes[Math.max(0, (sizes.indexOf(cur) === -1 ? 2 : sizes.indexOf(cur)) - 1)];
        }

        if (lower.includes('high contrast')) settingsPatch.highContrast = !/\b(off|disable)\b/.test(lower);
        if (Object.keys(settingsPatch).length > 0) await exec('update_settings', settingsPatch);

        if (lower.includes('bionic')) await exec('reader_toggle_feature', { feature: 'bionic', enabled: /\b(off|disable)\b/.test(lower) ? false : (/\b(on|enable)\b/.test(lower) ? true : undefined) });
        if (lower.includes('syllable')) await exec('reader_toggle_feature', { feature: 'syllables', enabled: /\b(off|disable)\b/.test(lower) ? false : (/\b(on|enable)\b/.test(lower) ? true : undefined) });
        if (lower.includes('ruler') || lower.includes('line guide')) await exec('reader_toggle_feature', { feature: 'ruler', enabled: /\b(off|disable)\b/.test(lower) ? false : (/\b(on|enable)\b/.test(lower) ? true : undefined) });
        if (lower.includes('word box')) await exec('reader_toggle_feature', { feature: 'wordBox', enabled: /\b(off|disable)\b/.test(lower) ? false : (/\b(on|enable)\b/.test(lower) ? true : undefined) });

        if (lower.includes('sample story') || lower.includes('load sample')) await exec('reader_load_sample', {});

        if (lower.includes('brown noise')) await exec('focus_audio_control', { sound: 'brown' });
        else if (lower.includes('pink noise')) await exec('focus_audio_control', { sound: 'pink' });
        else if (lower.includes('rain sound') || lower.includes('gentle rain')) await exec('focus_audio_control', { sound: 'rain' });
        else if (/\b(stop|pause)\s+(focus\s+)?(sound|audio|noise)\b/.test(lower)) await exec('focus_audio_control', { sound: 'off' });

        if (/\b(read aloud|read this|speak this|start reading)\b/.test(lower)) await exec('tts_control', { action: 'play' });
        else if (/\b(stop reading|stop speaking|pause reading)\b/.test(lower)) await exec('tts_control', { action: lower.includes('pause') ? 'pause' : 'stop' });

        if (lower.includes('simplif') || lower.includes('easier') || lower.includes('plain language')) {
            const reader = getReaderText();
            if (reader.text) {
                const res = await exec('reader_simplify', {});
                if (res.ok && window.DA_Simplifier) {
                    const simplified = window.DA_Simplifier.simplify(reader.text.substring(0, 800));
                    notes.push(`Here is the simplified version:\n\n${simplified.text}`);
                }
            } else {
                notes.push('Load a document into the **Reader** first, and I will simplify it for you right away.');
            }
        }

        if (lower.includes('study mode') || lower.includes('start studying')) {
            await exec('flashcards_start_study', {});
        } else if (/\b(create|make|add)\b.*\b(flashcard|card)s?\b/.test(lower)) {
            const pairMatch = userPrompt.match(/(?:flashcard|card)\s+([^:]+?)\s*[:\-]\s*(.+)$/i);
            if (pairMatch) {
                await exec('flashcards_create', { cards: [{ front: pairMatch[1].trim(), back: pairMatch[2].trim() }] });
            } else {
                const generated = extractKeywordsForFlashcards(getReaderText().text || getWriterText(), 3);
                if (generated.length > 0) {
                    await exec('flashcards_create', { cards: generated });
                    notes.push(`Added ${generated.length} study cards from your current text: **${generated.map(c => c.front).join('**, **')}**.`);
                } else {
                    notes.push('Load text in the Reader or Writer first, or say: `create flashcard phoneme : smallest unit of sound`.');
                }
            }
        }

        const newDocMatch = userPrompt.match(/(?:new document|create document)\s+(?:titled|called|named)?\s*["']?([^"']+)["']?$/i);
        if (newDocMatch) await exec('writer_manage_docs', { action: 'create', title: newDocMatch[1].trim() });
        else if (lower.includes('list') && lower.includes('document')) {
            const res = await exec('writer_manage_docs', { action: 'list' });
            if (res.ok && res.data?.documents) notes.push('Saved documents:\n' + res.data.documents.map(d => `• **${d.title}**`).join('\n'));
        }

        const insertMatch = userPrompt.match(/^(?:insert|write|add to writer)\s*:\s*(.+)$/i);
        if (insertMatch) await exec('writer_set_text', { text: insertMatch[1].trim(), mode: 'append' });

        if (executedActions.length > 0) {
            const extra = notes.length ? `\n\n${notes.join('\n\n')}` : '';
            return {
                text: `Done! I updated your workspace:\n${executedActions.map(a => `• ${a}`).join('\n')}${extra}`,
                actions: executedActions
            };
        }

        const activeView = getActiveView();
        const reader = getReaderText();
        const writerText = getWriterText();

        if (lower.includes('explain') || lower.includes('summar') || lower.includes('what is this about')) {
            const source = activeView === 'writer' ? writerText : reader.text;
            if (!source || source.length < 10) {
                return { text: 'I am ready to explain! Load a PDF, DOCX, or text into the **Reader** (or write in the **Writer**) and ask me again.', actions: [] };
            }
            const cleanSentences = source.split(/(?<=[.?!])\s+/).filter(s => s.trim().length > 12).slice(0, 3);
            return {
                text: `Here is a quick plain-English summary:\n\n` + cleanSentences.map((s, idx) => `• **Point ${idx + 1}**: ${s}`).join('\n\n') + `\n\n*Would you like me to simplify this in the Reader or create flashcards?*`,
                actions: []
            };
        }

        if (lower.includes('spell') || lower.includes('review') || lower.includes('check') || lower.includes('grammar')) {
            if (writerText.trim().length > 0) {
                return {
                    text: `I reviewed your **Writer** draft (${writerText.trim().split(/\s+/).length} words)!\n\n• **Great job** getting your ideas down.\n• **Tip**: Watch out for sound-alike words like *their / there / they're* and *quiet / quite*.\n\n*Say "read aloud" anytime if you'd like to hear your draft!*`,
                    actions: []
                };
            }
            return { text: 'Switch to **Write** (`Alt+2`) and type a few sentences, then ask me to review your draft!', actions: [] };
        }

        if (lower.includes('word') || lower.includes('syllable') || lower.includes('look up')) {
            const lookupMatch = userPrompt.match(/(?:look up|define|syllables for)\s+([a-zA-Z'-]+)/i);
            if (lookupMatch) {
                const res = await exec('reader_lookup_word', { word: lookupMatch[1] });
                const dict = res.data;
                if (dict?.found && dict.meanings?.[0]) {
                    return {
                        text: `**${dict.word}** ${dict.phonetic || ''}\n• *${dict.meanings[0].partOfSpeech}*: ${dict.meanings[0].definition}`,
                        actions: executedActions
                    };
                }
            }
            return { text: 'Click any word in the **Reader** to see its syllables and hear its pronunciation, or ask me: `look up <word>`.', actions: [] };
        }

        if (lower.includes('hello') || lower.includes('hi') || lower.includes('who are you') || lower.includes('help')) {
            return {
                text: `Hi! I'm **Lexi**, your built-in workspace AI companion.\n\nI can help you with:\n• **Reader**: *"Load sample story"*, *"Simplify this"*, *"Turn on bionic reading"*, *"Read aloud"*\n• **Writer**: *"Switch to writer"*, *"New document Essay"*, *"Review my draft"*\n• **Flashcards**: *"Make flashcards from this"*, *"Start study mode"*\n• **Comfort**: *"Set tint to mint"*, *"Use Lexend font"*, *"Play brown noise"*`,
                actions: []
            };
        }

        return {
            text: `I heard: "${userPrompt}".\n\nTry asking me anything about your reading or writing, or try a command like *"turn on bionic reading"*, *"set tint to cream"*, or *"make flashcards from this"*.`,
            actions: []
        };
    }

    // =========================================================================
    // BUILT-IN SERVER-SIDE AI CLIENT (No user API key required)
    // =========================================================================
    async function queryAI(userPrompt) {
        const ctxState = WORKSPACE_TOOLS.get_workspace_state.execute().data;
        const contextNote = `[Workspace Snapshot: activeView=${ctxState.activeView}, readerTitle="${ctxState.reader.title}" (${ctxState.reader.wordCount} words), writerWords=${ctxState.writer.wordCount}, flashcards=${ctxState.flashcards.total} (${ctxState.flashcards.due} due), font=${ctxState.settings.fontFamily || 'OpenDyslexic'}, tint=${ctxState.settings.tintOverlay || 'cream'}, focusAudio=${ctxState.focusAudio}]`;
        const excerpt = ctxState.activeView === 'writer' ? ctxState.writer.excerpt : ctxState.reader.excerpt;
        const promptWithContext = excerpt
            ? `${contextNote}\n[Active Text Excerpt: "${excerpt.substring(0, 1200)}"]\n\nUser: ${userPrompt}`
            : `${contextNote}\n\nUser: ${userPrompt}`;

        const prior = state.history.slice(0, -1).slice(-6);
        const messages = [{ role: 'system', content: SYSTEM_INSTRUCTION }];
        for (const h of prior) {
            messages.push({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text });
        }
        messages.push({ role: 'user', content: promptWithContext });

        const tools = getOpenAITools();
        const executedActions = [];

        try {
            for (let round = 0; round < 4; round++) {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 30000);

                const res = await fetch(AI_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    signal: controller.signal,
                    body: JSON.stringify({
                        messages,
                        tools,
                        tool_choice: 'auto',
                        temperature: 0.6,
                        top_p: 0.95,
                        max_tokens: 1024
                    })
                });
                clearTimeout(timeoutId);

                if (!res.ok) {
                    return handleOfflineCognitiveResponse(userPrompt);
                }

                const data = await res.json();
                const message = data?.choices?.[0]?.message;
                if (!message) break;

                const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
                if (toolCalls.length > 0) {
                    messages.push({ role: 'assistant', content: message.content || null, tool_calls: toolCalls });

                    for (const call of toolCalls) {
                        const fnName = call?.function?.name;
                        let parsedArgs = {};
                        try {
                            parsedArgs = typeof call?.function?.arguments === 'string'
                                ? JSON.parse(call.function.arguments || '{}')
                                : (call?.function?.arguments || {});
                        } catch {
                            parsedArgs = {};
                        }
                        const toolResult = await runWorkspaceTool(fnName, parsedArgs);
                        if (toolResult.ok && toolResult.summary) {
                            executedActions.push(toolResult.summary);
                        }
                        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(toolResult) });
                    }
                    continue;
                }

                const contentText = typeof message.content === 'string' ? message.content.trim() : '';
                if (contentText) {
                    return { text: contentText, actions: executedActions };
                }
                break;
            }

            return handleOfflineCognitiveResponse(userPrompt);
        } catch {
            return handleOfflineCognitiveResponse(userPrompt);
        }
    }

    // =========================================================================
    // SPEECH SYNTHESIS & RECOGNITION
    // =========================================================================
    function speakText(text) {
        if (state.isMuted || !state.synth) return;
        state.synth.cancel();

        const speechClean = String(text || '')
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/\*(.*?)\*/g, '$1')
            .replace(/`([^`]+)`/g, '$1')
            .replace(/^[•\-*]\s+/gm, '')
            .trim();
        if (!speechClean) return;

        const utterance = new SpeechSynthesisUtterance(speechClean);
        utterance.rate = 0.92;
        utterance.pitch = 1.0;

        const voices = state.synth.getVoices();
        const preferredVoice = voices.find(v =>
            v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Online') || v.name.includes('Google') || v.name.includes('Samantha'))
        ) || voices.find(v => v.lang.startsWith('en'));
        if (preferredVoice) utterance.voice = preferredVoice;

        const visualizer = document.getElementById('lexi-voice-visualizer');
        const visualizerLabel = document.getElementById('lexi-voice-label');

        utterance.onstart = () => {
            state.isSpeaking = true;
            if (visualizer) visualizer.classList.add('active');
            if (visualizerLabel) visualizerLabel.textContent = 'Lexi is speaking...';
        };
        utterance.onend = utterance.onerror = () => {
            state.isSpeaking = false;
            if (!state.isListening && visualizer) visualizer.classList.remove('active');
        };

        state.currentUtterance = utterance;
        state.synth.speak(utterance);
    }

    function stopSpeaking() {
        if (state.synth) {
            state.synth.cancel();
            state.isSpeaking = false;
            const visualizer = document.getElementById('lexi-voice-visualizer');
            if (visualizer && !state.isListening) visualizer.classList.remove('active');
        }
    }

    function initSpeechRecognition() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) return null;

        const rec = new SpeechRec();
        rec.continuous = false;
        rec.interimResults = true;
        rec.lang = 'en-US';

        const micBtn = document.getElementById('btn-lexi-mic');
        const visualizer = document.getElementById('lexi-voice-visualizer');
        const visualizerLabel = document.getElementById('lexi-voice-label');
        const inputField = document.getElementById('lexi-input');

        rec.onstart = () => {
            state.isListening = true;
            stopSpeaking();
            if (micBtn) micBtn.classList.add('listening');
            if (visualizer) visualizer.classList.add('active');
            if (visualizerLabel) visualizerLabel.textContent = 'Listening to you...';
        };
        rec.onresult = (event) => {
            let interim = '';
            let final = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) final += event.results[i][0].transcript;
                else interim += event.results[i][0].transcript;
            }
            if (inputField) inputField.value = final || interim;
            if (visualizerLabel) visualizerLabel.textContent = `Hearing: "${(final || interim).slice(-35)}"`;
            if (final && final.trim().length > 1) sendMessage(final.trim());
        };
        rec.onerror = rec.onend = () => {
            state.isListening = false;
            if (micBtn) micBtn.classList.remove('listening');
            if (!state.isSpeaking && visualizer) visualizer.classList.remove('active');
        };
        return rec;
    }

    function toggleListening() {
        if (!state.recognition) state.recognition = initSpeechRecognition();
        if (!state.recognition) {
            window.showToast?.('Speech recognition is not supported in this browser. Try typing below!', 'ℹ️');
            return;
        }
        if (state.isListening) state.recognition.stop();
        else {
            try { state.recognition.start(); } catch (_) {}
        }
    }

    // =========================================================================
    // UI RENDERING & MESSAGES (XSS-SAFE)
    // =========================================================================
    function escapeHtml(text) {
        if (window.DA_Security?.escapeHtml) return window.DA_Security.escapeHtml(text);
        return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function formatSafeMarkdown(text) {
        const escaped = escapeHtml(text);
        return escaped
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*(.*?)\*/g, '<em>$1</em>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/^[•\-*]\s+(.*)$/gm, '<li>$1</li>')
            .replace(/(<li>[\s\S]*<\/li>)/, '<ul>$1</ul>')
            .replace(/\n\n/g, '</p><p>')
            .replace(/\n/g, '<br/>');
    }

    function appendMessage(role, text, executedActions = []) {
        const chatBody = document.getElementById('lexi-messages');
        if (!chatBody) return;

        const msgDiv = document.createElement('div');
        msgDiv.className = `lexi-message ${role}`;

        const bubble = document.createElement('div');
        bubble.className = 'lexi-bubble';
        bubble.innerHTML = `<p>${formatSafeMarkdown(text)}</p>`;
        msgDiv.appendChild(bubble);

        if (role === 'assistant' && Array.isArray(executedActions) && executedActions.length > 0) {
            const actionsExecuted = document.createElement('div');
            actionsExecuted.className = 'lexi-actions-executed';
            for (const actionLabel of executedActions) {
                const pill = document.createElement('span');
                pill.className = 'lexi-executed-pill';
                pill.textContent = `✓ ${actionLabel}`;
                actionsExecuted.appendChild(pill);
            }
            msgDiv.appendChild(actionsExecuted);
        }

        if (role === 'assistant') {
            const actionsRow = document.createElement('div');
            actionsRow.className = 'lexi-msg-actions';

            const btnSpeak = document.createElement('button');
            btnSpeak.type = 'button';
            btnSpeak.className = 'lexi-action-pill';
            btnSpeak.textContent = '🔊 Listen';
            btnSpeak.addEventListener('click', () => speakText(text));

            const btnCopy = document.createElement('button');
            btnCopy.type = 'button';
            btnCopy.className = 'lexi-action-pill';
            btnCopy.textContent = '📋 Copy';
            btnCopy.addEventListener('click', () => {
                navigator.clipboard?.writeText(text);
                window.showToast?.('Copied to clipboard!', '✓');
            });

            const btnInsert = document.createElement('button');
            btnInsert.type = 'button';
            btnInsert.className = 'lexi-action-pill';
            btnInsert.textContent = '✍️ Insert';
            btnInsert.addEventListener('click', () => {
                const clean = text.replace(/^[•\-*]\s+/gm, '').replace(/\*\*/g, '');
                runWorkspaceTool('writer_set_text', { text: clean, mode: 'append' });
            });

            actionsRow.append(btnSpeak, btnCopy, btnInsert);
            msgDiv.appendChild(actionsRow);
        }

        chatBody.appendChild(msgDiv);
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    async function sendMessage(userText) {
        if (!userText || !userText.trim()) return;
        const text = userText.trim();

        const inputField = document.getElementById('lexi-input');
        if (inputField) inputField.value = '';

        appendMessage('user', text);
        state.history.push({ role: 'user', text });

        const chatBody = document.getElementById('lexi-messages');
        const typingDiv = document.createElement('div');
        typingDiv.className = 'lexi-message assistant lexi-typing';
        typingDiv.id = 'lexi-typing-indicator';
        typingDiv.innerHTML = `<div class="lexi-bubble" style="opacity: 0.7;">Thinking...</div>`;
        chatBody?.appendChild(typingDiv);
        if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;

        try {
            const reply = await queryAI(text);
            document.getElementById('lexi-typing-indicator')?.remove();
            const replyText = typeof reply === 'string' ? reply : reply.text;
            const actions = typeof reply === 'object' && Array.isArray(reply.actions) ? reply.actions : [];
            appendMessage('assistant', replyText, actions);
            state.history.push({ role: 'model', text: replyText });

            if (state.voiceMode && !state.isMuted) speakText(replyText);
        } catch {
            document.getElementById('lexi-typing-indicator')?.remove();
            const fallback = await handleOfflineCognitiveResponse(text);
            appendMessage('assistant', fallback.text, fallback.actions);
        }
    }

    // =========================================================================
    // INITIALIZATION & UI INJECTION
    // =========================================================================
    function injectLexiUI() {
        if (document.getElementById('lexi-assistant-container')) return;

        // Clean up any legacy user-saved keys from previous versions
        try {
            localStorage.removeItem('da_gemini_api_key');
            localStorage.removeItem('da_lexi_api_key');
        } catch (_) {}

        const container = document.createElement('div');
        container.id = 'lexi-assistant-container';
        container.innerHTML = `
            <button
                type="button"
                id="btn-lexi-toggle"
                class="lexi-launcher-btn"
                title="Ask Lexi AI (Alt+A)"
                aria-label="Open Lexi AI Workspace Assistant"
            >
                <div class="lexi-avatar-icon" aria-hidden="true">
                    <span>⚡</span>
                    <span class="lexi-live-dot"></span>
                </div>
                <span>Ask Lexi AI</span>
            </button>

            <aside
                id="lexi-drawer"
                class="lexi-drawer hidden"
                role="complementary"
                aria-label="Lexi AI Workspace Assistant"
            >
                <div class="lexi-header">
                    <div class="lexi-header-brand">
                        <div class="lexi-avatar-icon" style="width:28px; height:28px;" aria-hidden="true">
                            <span>⚡</span>
                        </div>
                        <div>
                            <div class="lexi-header-title">
                                <span>Lexi AI</span>
                                <span class="lexi-header-badge" style="background:#CDE4D6;color:#166534;">Ready</span>
                            </div>
                            <div class="lexi-header-subtitle">Built-in Workspace Assistant</div>
                        </div>
                    </div>
                    <div class="lexi-header-actions">
                        <button type="button" class="lexi-icon-btn ${state.voiceMode ? 'active' : ''}" id="btn-lexi-voice-toggle" title="Toggle Auto-Speak Voice Mode" aria-label="Toggle Voice Mode">🗣</button>
                        <button type="button" class="lexi-icon-btn ${state.isMuted ? 'active' : ''}" id="btn-lexi-mute-toggle" title="Mute/Unmute Speech" aria-label="Mute Speech">${state.isMuted ? '🔇' : '🔊'}</button>
                        <button type="button" class="lexi-icon-btn" id="btn-lexi-close" title="Close Assistant" aria-label="Close Lexi Assistant">✕</button>
                    </div>
                </div>

                <div class="lexi-voice-visualizer" id="lexi-voice-visualizer" aria-live="polite">
                    <div class="lexi-wave-bar"></div>
                    <div class="lexi-wave-bar"></div>
                    <div class="lexi-wave-bar"></div>
                    <div class="lexi-wave-bar"></div>
                    <div class="lexi-wave-bar"></div>
                    <span id="lexi-voice-label" style="margin-left: 6px;">Listening...</span>
                </div>

                <div class="lexi-chips-bar" role="toolbar" aria-label="Quick Workspace Actions">
                    <button type="button" class="lexi-chip" data-prompt="Explain this page simply">💡 Explain</button>
                    <button type="button" class="lexi-chip" data-prompt="Simplify this text into plain language">✨ Simplify</button>
                    <button type="button" class="lexi-chip" data-prompt="Turn on bionic reading">🧠 Bionic</button>
                    <button type="button" class="lexi-chip" data-prompt="Read aloud">🔊 Read Aloud</button>
                    <button type="button" class="lexi-chip" data-prompt="Make flashcards from this">🃏 Make Cards</button>
                    <button type="button" class="lexi-chip" data-prompt="Review my writing draft gently">✍️ Review Draft</button>
                    <button type="button" class="lexi-chip" data-prompt="Set tint to mint">🎨 Mint Tint</button>
                </div>

                <div class="lexi-chat-body" id="lexi-messages" role="log" aria-live="polite">
                    <div class="lexi-message assistant">
                        <div class="lexi-bubble">
                            <p>Hi! I'm <strong>Lexi</strong>, your built-in workspace AI assistant.</p>
                            <p>No setup needed — I can <strong>read, simplify, write, create flashcards, and adjust fonts or tints</strong> across the whole workspace. Ask me anything!</p>
                        </div>
                    </div>
                </div>

                <div class="lexi-input-area">
                    <button type="button" id="btn-lexi-mic" class="lexi-mic-btn" title="Talk to Lexi (Voice Mode)" aria-label="Speak to Lexi">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path>
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                            <line x1="12" y1="19" x2="12" y2="23"></line>
                            <line x1="8" y1="23" x2="16" y2="23"></line>
                        </svg>
                    </button>
                    <input type="text" id="lexi-input" class="lexi-text-input" placeholder="Ask Lexi to do anything in the workspace..." aria-label="Message Lexi" />
                    <button type="button" id="btn-lexi-send" class="lexi-send-btn" title="Send Message" aria-label="Send Message">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                            <line x1="22" y1="2" x2="11" y2="13"></line>
                            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                        </svg>
                    </button>
                </div>
            </aside>
        `;

        document.body.appendChild(container);

        const launcherBtn = document.getElementById('btn-lexi-toggle');
        const drawer = document.getElementById('lexi-drawer');
        const closeBtn = document.getElementById('btn-lexi-close');
        const voiceToggleBtn = document.getElementById('btn-lexi-voice-toggle');
        const muteToggleBtn = document.getElementById('btn-lexi-mute-toggle');
        const micBtn = document.getElementById('btn-lexi-mic');
        const sendBtn = document.getElementById('btn-lexi-send');
        const inputField = document.getElementById('lexi-input');

        function toggleDrawer(force) {
            state.isOpen = typeof force === 'boolean' ? force : !state.isOpen;
            if (drawer) {
                drawer.classList.toggle('hidden', !state.isOpen);
                if (state.isOpen) inputField?.focus();
                else {
                    stopSpeaking();
                    if (state.isListening && state.recognition) state.recognition.stop();
                }
            }
        }

        launcherBtn?.addEventListener('click', () => toggleDrawer());
        closeBtn?.addEventListener('click', () => toggleDrawer(false));

        window.addEventListener('keydown', (e) => {
            if (e.altKey && (e.key === 'a' || e.key === 'A')) {
                e.preventDefault();
                toggleDrawer();
            }
        });

        voiceToggleBtn?.addEventListener('click', () => {
            state.voiceMode = !state.voiceMode;
            localStorage.setItem(STORAGE_KEY_VOICE_MODE, state.voiceMode.toString());
            voiceToggleBtn.classList.toggle('active', state.voiceMode);
            window.showToast?.(state.voiceMode ? 'Voice Auto-Speak ON' : 'Voice Auto-Speak OFF', '🗣');
        });

        muteToggleBtn?.addEventListener('click', () => {
            state.isMuted = !state.isMuted;
            localStorage.setItem(STORAGE_KEY_MUTED, state.isMuted.toString());
            muteToggleBtn.classList.toggle('active', state.isMuted);
            muteToggleBtn.textContent = state.isMuted ? '🔇' : '🔊';
            if (state.isMuted) stopSpeaking();
            window.showToast?.(state.isMuted ? 'Lexi Muted' : 'Lexi Unmuted', state.isMuted ? '🔇' : '🔊');
        });

        document.querySelectorAll('.lexi-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const prompt = chip.dataset.prompt;
                if (prompt) sendMessage(prompt);
            });
        });

        micBtn?.addEventListener('click', toggleListening);
        sendBtn?.addEventListener('click', () => inputField && sendMessage(inputField.value));
        inputField?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                sendMessage(inputField.value);
            }
        });
    }

    window.DA_Lexi = {
        open() {
            const drawer = document.getElementById('lexi-drawer');
            if (drawer) drawer.classList.remove('hidden');
            state.isOpen = true;
        },
        close() {
            const drawer = document.getElementById('lexi-drawer');
            if (drawer) drawer.classList.add('hidden');
            state.isOpen = false;
            stopSpeaking();
        },
        ask(prompt) {
            this.open();
            return sendMessage(prompt);
        },
        runTool: runWorkspaceTool,
        getTools() {
            return Object.keys(WORKSPACE_TOOLS);
        },
        speak: speakText,
        stopSpeaking
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectLexiUI);
    } else {
        injectLexiUI();
    }
})();
