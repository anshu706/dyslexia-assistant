import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createMockElement(id = '') {
    const classes = new Set();
    const listeners = {};
    const children = [];
    const el = {
        id,
        tagName: 'DIV',
        value: '',
        innerText: '',
        textContent: '',
        style: {},
        dataset: {},
        children,
        classList: {
            add: (...c) => c.forEach(x => classes.add(x)),
            remove: (...c) => c.forEach(x => classes.delete(x)),
            toggle: (c, force) => {
                if (typeof force === 'boolean') {
                    if (force) classes.add(c);
                    else classes.delete(c);
                    return force;
                }
                if (classes.has(c)) { classes.delete(c); return false; }
                classes.add(c); return true;
            },
            contains: (c) => classes.has(c)
        },
        setAttribute() {},
        getAttribute() { return ''; },
        addEventListener(evt, fn) {
            listeners[evt] = listeners[evt] || [];
            listeners[evt].push(fn);
        },
        dispatchEvent(evt) {
            (listeners[evt.type] || []).forEach(fn => fn(evt));
        },
        click() {
            if (id === 'tool-bionic') el.classList.toggle('active');
            (listeners.click || []).forEach(fn => fn({ currentTarget: el, target: el }));
        },
        appendChild(child) { children.push(child); return child; },
        append(...items) { children.push(...items); },
        remove() {},
        focus() {},
        querySelector() { return null; },
        querySelectorAll() { return []; }
    };
    return el;
}

function loadLexiSandbox(mockFetch = null) {
    const storage = new Map();
    const elements = new Map([
        ['view-reader', createMockElement('view-reader')],
        ['view-writer', createMockElement('view-writer')],
        ['view-flashcards', createMockElement('view-flashcards')],
        ['writer-editor', Object.assign(createMockElement('writer-editor'), { tagName: 'TEXTAREA' })],
        ['tool-bionic', createMockElement('tool-bionic')],
        ['btn-load-sample', createMockElement('btn-load-sample')],
        ['reader-content', createMockElement('reader-content')]
    ]);
    elements.get('view-reader').classList.add('active');

    let currentSettings = { fontFamily: 'OpenDyslexic', tintOverlay: 'cream', wordFocusBox: true };
    let activeView = 'reader';

    const document = {
        readyState: 'complete',
        body: createMockElement('body'),
        getElementById: (id) => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => createMockElement(),
        addEventListener: () => {},
        dispatchEvent: (evt) => {
            if (evt.type === 'da:addFlashcard' && evt.detail) {
                const cards = JSON.parse(storage.get('dyslexia_flashcards') || '[]');
                cards.push(evt.detail);
                storage.set('dyslexia_flashcards', JSON.stringify(cards));
            }
        }
    };

    const windowObj = {
        document,
        localStorage: {
            getItem: (k) => (storage.has(k) ? storage.get(k) : null),
            setItem: (k, v) => storage.set(k, String(v)),
            removeItem: (k) => storage.delete(k)
        },
        navigator: { clipboard: { writeText: async () => {} } },
        CustomEvent: class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
        Event: class Event { constructor(type) { this.type = type; } },
        getSelection: () => ({ toString: () => '' }),
        addEventListener: () => {},
        DA_SETTINGS: currentSettings,
        DA_switchView: (view) => { activeView = view; },
        DA_applySettings: (patch) => {
            currentSettings = { ...currentSettings, ...patch };
            windowObj.DA_SETTINGS = currentSettings;
            return currentSettings;
        },
        DA_Simplifier: {
            simplify: (text) => ({ text: text.replace(/utilize/gi, 'use'), replacementCount: 1, splitCount: 0 })
        },
        DA_Audio: { play: () => {}, stop: () => {}, getCurrentType: () => 'off' },
        showToast: () => {}
    };

    const code = fs.readFileSync(path.resolve('js/ai-assistant.js'), 'utf8');
    vm.runInNewContext(code, {
        window: windowObj,
        document,
        localStorage: windowObj.localStorage,
        navigator: windowObj.navigator,
        CustomEvent: windowObj.CustomEvent,
        Event: windowObj.Event,
        fetch: mockFetch || (async () => ({ ok: false, status: 503, json: async () => ({}) })),
        setTimeout,
        clearTimeout,
        AbortController,
        console
    });

    return {
        lexi: windowObj.DA_Lexi,
        getView: () => activeView,
        getSettings: () => currentSettings,
        getStorage: () => storage,
        elements
    };
}

test('Lexi AI exposes all workspace tools', () => {
    const { lexi } = loadLexiSandbox();
    const tools = lexi.getTools();
    assert.ok(tools.includes('get_workspace_state'));
    assert.ok(tools.includes('switch_view'));
    assert.ok(tools.includes('reader_load_text'));
    assert.ok(tools.includes('reader_simplify'));
    assert.ok(tools.includes('reader_toggle_feature'));
    assert.ok(tools.includes('writer_set_text'));
    assert.ok(tools.includes('flashcards_create'));
    assert.ok(tools.includes('update_settings'));
    assert.ok(tools.includes('focus_audio_control'));
    assert.ok(tools.includes('open_modal'));
});

test('Lexi AI runTool controls views, settings, writer, and flashcards', async () => {
    const ctx = loadLexiSandbox();

    const viewRes = await ctx.lexi.runTool('switch_view', { view: 'writer' });
    assert.equal(viewRes.ok, true);
    assert.equal(ctx.getView(), 'writer');

    const settingsRes = await ctx.lexi.runTool('update_settings', { tintOverlay: 'mint', fontFamily: 'Lexend' });
    assert.equal(settingsRes.ok, true);
    assert.equal(ctx.getSettings().tintOverlay, 'mint');
    assert.equal(ctx.getSettings().fontFamily, 'Lexend');

    const writerRes = await ctx.lexi.runTool('writer_set_text', { text: 'My accessible draft', mode: 'replace' });
    assert.equal(writerRes.ok, true);
    assert.equal(ctx.elements.get('writer-editor').value, 'My accessible draft');

    const fcRes = await ctx.lexi.runTool('flashcards_create', {
        cards: [{ front: 'phoneme', back: 'smallest unit of sound' }]
    });
    assert.equal(fcRes.ok, true);
    const savedCards = JSON.parse(ctx.getStorage().get('dyslexia_flashcards') || '[]');
    assert.equal(savedCards.length, 1);
    assert.equal(savedCards[0].front, 'phoneme');
});

test('Lexi AI offline fallback handles multi-action workspace prompts', async () => {
    const ctx = loadLexiSandbox();
    await ctx.lexi.ask('Load sample story, turn on bionic reading, and set tint to blue');

    assert.equal(ctx.elements.get('tool-bionic').classList.contains('active'), true);
    assert.equal(ctx.getSettings().tintOverlay, 'blue');
});

test('Lexi AI calls server-side /api/ai/chat with no client API key and executes tool_calls', async () => {
    const calls = [];
    const mockFetch = async (url, opts) => {
        calls.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
        if (calls.length === 1) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: null,
                            tool_calls: [{
                                id: 'call_1',
                                type: 'function',
                                function: {
                                    name: 'update_settings',
                                    arguments: JSON.stringify({ tintOverlay: 'mint', fontFamily: 'Lexend' })
                                }
                            }]
                        }
                    }]
                })
            };
        }
        return {
            ok: true,
            status: 200,
            json: async () => ({
                choices: [{
                    message: {
                        role: 'assistant',
                        content: 'Updated your workspace to mint tint with Lexend font!'
                    }
                }]
            })
        };
    };

    const ctx = loadLexiSandbox(mockFetch);
    await ctx.lexi.ask('Set mint tint and Lexend font');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, '/api/ai/chat');
    assert.equal(calls[0].headers.Authorization, undefined);
    assert.equal(ctx.getSettings().tintOverlay, 'mint');
    assert.equal(ctx.getSettings().fontFamily, 'Lexend');
});
