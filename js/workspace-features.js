/**
 * Dyslexia Assistant - Unified Workspace Features Controller
 * Wires all Reader, Writer, TTS, Bionic, Word Box, Line Guide, Share, PDF,
 * Progress, and Flashcard Import controls for React WorkspaceApp.jsx.
 */
(function (root) {
  'use strict';

  function initWorkspaceFeatures() {
    if (typeof root.document === 'undefined') return;
    if (root.__DA_FEATURES_READY) return;
    const doc = root.document;
    const readerContent = doc.getElementById('reader-content');
    const editorContent = doc.getElementById('editor-content');
    if (!readerContent && !editorContent) return;
    root.__DA_FEATURES_READY = true;

    let currentRawText = '';
    let isBionicOn = false;
    let isWordBoxOn = false;
    let isLineGuideOn = false;
    let currentDocId = null;

    // =========================================================================
    // HELPER: Word count & safe reader rendering
    // =========================================================================
    function countWords(text) {
      const cleaned = String(text || '').trim();
      return cleaned ? cleaned.split(/\s+/).length : 0;
    }

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function renderReaderText(text, title = 'Loaded Document') {
      currentRawText = String(text || '').trim();
      if (!readerContent) return;

      const titleEl = doc.getElementById('doc-title-display');
      const countEl = doc.getElementById('doc-word-count');
      if (titleEl) titleEl.textContent = title;
      if (countEl) {
        const wc = countWords(currentRawText);
        countEl.textContent = `${wc} ${wc === 1 ? 'word' : 'words'}`;
      }

      if (!currentRawText) return;

      const paragraphs = currentRawText.split(/\n{2,}|\r\n\r\n/).filter(Boolean);
      const html = paragraphs
        .map((p) => {
          const words = p.trim().split(/\s+/);
          const rendered = words
            .map((w) => {
              const safe = escapeHtml(w);
              if (isBionicOn && w.length >= 2) {
                const split = Math.ceil(w.length * 0.45);
                return `<strong class="bionic-fixation">${escapeHtml(w.slice(0, split))}</strong>${escapeHtml(w.slice(split))}`;
              }
              return safe;
            })
            .join(' ');
          return `<p class="reader-paragraph" style="margin-bottom:1.1em;">${rendered}</p>`;
        })
        .join('');

      readerContent.innerHTML = html;
      readerContent.classList.toggle('word-box-active', isWordBoxOn);
      root.DA_Stats?.addWords?.(countWords(currentRawText));
      root.DA_AuthSync?.scheduleSync?.();
    }

    // Listen to custom paste/file events dispatched by app.js
    doc.addEventListener('da:loadText', (e) => {
      const txt = e?.detail?.text || '';
      if (txt) {
        renderReaderText(txt, e?.detail?.title || 'Pasted Text');
        root.showToast?.('Text loaded into Reader!', '📖');
      }
    });

    // =========================================================================
    // READER: Upload (TXT, PDF, DOCX)
    // =========================================================================
    const fileInput = doc.getElementById('file-input');
    if (fileInput) {
      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const name = file.name || 'Document';
        const lower = name.toLowerCase();
        try {
          let extracted = '';
          if (lower.endsWith('.txt')) {
            extracted = await file.text();
          } else if (lower.endsWith('.pdf') && root.pdfjsLib) {
            const buf = await file.arrayBuffer();
            if (root.pdfjsLib.GlobalWorkerOptions) {
              root.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
            }
            const pdf = await root.pdfjsLib.getDocument({ data: buf }).promise;
            const pages = [];
            for (let i = 1; i <= pdf.numPages; i++) {
              const page = await pdf.getPage(i);
              const content = await page.getTextContent();
              pages.push(content.items.map((it) => it.str).join(' '));
            }
            extracted = pages.join('\n\n');
          } else if ((lower.endsWith('.docx') || lower.endsWith('.doc')) && root.mammoth) {
            const buf = await file.arrayBuffer();
            const result = await root.mammoth.extractRawText({ arrayBuffer: buf });
            extracted = result.value || '';
          } else {
            extracted = await file.text();
          }

          if (!extracted.trim()) {
            root.showToast?.('No readable text found in that file.', '⚠');
          } else {
            renderReaderText(extracted, name);
            root.DA_switchView?.('reader');
            root.showToast?.(`Loaded "${name}"`, '📄');
          }
        } catch {
          root.showToast?.('Could not read file. Try a TXT, PDF, or DOCX.', '⚠');
        } finally {
          fileInput.value = '';
        }
      });
    }

    // =========================================================================
    // READER: PDF Print, Bionic, Word Box, Line Guide
    // =========================================================================
    doc.getElementById('btn-reader-pdf')?.addEventListener('click', () => {
      root.print?.();
    });

    const btnBionic = doc.getElementById('btn-bionic');
    btnBionic?.addEventListener('click', () => {
      isBionicOn = !isBionicOn;
      btnBionic.classList.toggle('active', isBionicOn);
      btnBionic.setAttribute('aria-pressed', String(isBionicOn));
      if (currentRawText) renderReaderText(currentRawText, doc.getElementById('doc-title-display')?.textContent || 'Document');
      root.showToast?.(isBionicOn ? 'Bionic reading ON' : 'Bionic reading OFF', '👁');
    });

    const btnWordBox = doc.getElementById('btn-word-box');
    btnWordBox?.addEventListener('click', () => {
      isWordBoxOn = !isWordBoxOn;
      btnWordBox.classList.toggle('active', isWordBoxOn);
      btnWordBox.setAttribute('aria-pressed', String(isWordBoxOn));
      readerContent?.classList.toggle('word-box-active', isWordBoxOn);
      root.showToast?.(isWordBoxOn ? 'Word box ON' : 'Word box OFF', '▢');
    });

    // Floating reading line guide
    let guideEl = doc.getElementById('da-line-guide-bar');
    if (!guideEl && readerContent) {
      guideEl = doc.createElement('div');
      guideEl.id = 'da-line-guide-bar';
      guideEl.className = 'hidden';
      guideEl.setAttribute('aria-hidden', 'true');
      guideEl.style.cssText =
        'position:fixed;left:0;right:0;height:38px;background:rgba(254,243,199,0.28);border-top:2px solid #D97706;border-bottom:2px solid #D97706;pointer-events:none;z-index:80;';
      doc.body.appendChild(guideEl);
    }
    doc.addEventListener('pointermove', (e) => {
      if (!isLineGuideOn || !guideEl) return;
      guideEl.style.top = `${Math.max(0, e.clientY - 19)}px`;
    }, { passive: true });

    const btnLineGuide = doc.getElementById('btn-line-guide');
    btnLineGuide?.addEventListener('click', () => {
      isLineGuideOn = !isLineGuideOn;
      btnLineGuide.classList.toggle('active', isLineGuideOn);
      btnLineGuide.setAttribute('aria-pressed', String(isLineGuideOn));
      guideEl?.classList.toggle('hidden', !isLineGuideOn);
      root.showToast?.(isLineGuideOn ? 'Line guide ON' : 'Line guide OFF', '═');
    });

    // =========================================================================
    // READER: Text-to-Speech (Speak / Stop / Voice Select / Rate / Volume)
    // =========================================================================
    const voiceSelect = doc.getElementById('voice-select');
    const ttsRate = doc.getElementById('tts-rate');
    const ttsVolume = doc.getElementById('tts-volume');
    const btnPlay = doc.getElementById('btn-tts-play');
    const btnStop = doc.getElementById('btn-tts-stop');

    const populateVoices = () => {
      if (!voiceSelect || !('speechSynthesis' in root)) return;
      const voices = root.speechSynthesis.getVoices() || [];
      voiceSelect.innerHTML = '';
      if (voices.length === 0) {
        const opt = doc.createElement('option');
        opt.value = '';
        opt.textContent = 'Default Voice';
        voiceSelect.appendChild(opt);
        return;
      }
      voices.forEach((v, i) => {
        const opt = doc.createElement('option');
        opt.value = String(i);
        opt.textContent = `${v.name} (${v.lang})`;
        voiceSelect.appendChild(opt);
      });
    };
    if ('speechSynthesis' in root) {
      populateVoices();
      root.speechSynthesis.onvoiceschanged = populateVoices;
    }

    btnPlay?.addEventListener('click', () => {
      if (!('speechSynthesis' in root)) {
        root.showToast?.('Speech synthesis is not supported in this browser.', '⚠');
        return;
      }
      const textToRead = currentRawText || readerContent?.innerText?.trim() || '';
      if (!textToRead) {
        root.showToast?.('Load or paste some text first to listen!', '🔊');
        return;
      }
      root.speechSynthesis.cancel();
      const utt = new root.SpeechSynthesisUtterance(textToRead);
      const voices = root.speechSynthesis.getVoices() || [];
      const selectedIdx = Number(voiceSelect?.value);
      if (Number.isFinite(selectedIdx) && voices[selectedIdx]) {
        utt.voice = voices[selectedIdx];
      }
      utt.rate = Number(ttsRate?.value || 1);
      utt.volume = Number(ttsVolume?.value || 1);
      utt.onend = () => {
        if (btnStop) btnStop.style.display = 'none';
        if (btnPlay) btnPlay.style.display = 'inline-flex';
      };
      if (btnPlay) btnPlay.style.display = 'none';
      if (btnStop) btnStop.style.display = 'inline-flex';
      root.speechSynthesis.speak(utt);
    });

    btnStop?.addEventListener('click', () => {
      root.speechSynthesis?.cancel?.();
      if (btnStop) btnStop.style.display = 'none';
      if (btnPlay) btnPlay.style.display = 'inline-flex';
    });

    // =========================================================================
    // READER: Share Lesson Modal
    // =========================================================================
    const shareModal = doc.getElementById('share-modal');
    const sharePreview = doc.getElementById('share-text-preview');
    const shareInput = doc.getElementById('share-link-input');
    doc.getElementById('btn-share-lesson')?.addEventListener('click', () => {
      const sample = (currentRawText || readerContent?.innerText || '').trim().slice(0, 220);
      const shareUrl = `${root.location.origin}/app?view=reader`;
      if (sharePreview) sharePreview.textContent = sample || 'Open Dyslexia Assistant to read with calming overlays and audio.';
      if (shareInput) shareInput.value = shareUrl;
      shareModal?.classList.remove('hidden');
    });
    doc.getElementById('close-share-modal')?.addEventListener('click', () => shareModal?.classList.add('hidden'));
    doc.getElementById('btn-copy-share-link')?.addEventListener('click', () => {
      if (shareInput?.value && root.navigator?.clipboard) {
        root.navigator.clipboard.writeText(shareInput.value).catch(() => {});
      }
      root.showToast?.('Share link copied!', '📋');
    });
    doc.getElementById('btn-share-whatsapp')?.addEventListener('click', () => {
      const url = encodeURIComponent(`Check out this reading lesson: ${shareInput?.value || root.location.origin}`);
      root.open?.(`https://wa.me/?text=${url}`, '_blank', 'noopener,noreferrer');
    });
    doc.getElementById('btn-share-email')?.addEventListener('click', () => {
      const body = encodeURIComponent(`Open this lesson in Dyslexia Assistant:\n${shareInput?.value || root.location.origin}`);
      root.location.href = `mailto:?subject=Dyslexia-Friendly%20Lesson&body=${body}`;
    });

    // =========================================================================
    // WRITER: New, Save, Export, Docs Panel, Search, Word Count
    // =========================================================================
    const docTitle = doc.getElementById('doc-title');
    const editorWordCount = doc.getElementById('editor-word-count');
    const editorStatus = doc.getElementById('editor-status');
    const docsPanel = doc.getElementById('docs-panel');
    const docsList = doc.getElementById('docs-list');
    const docSearch = doc.getElementById('doc-search');

    const loadDocs = () => {
      try {
        const list = JSON.parse(localStorage.getItem('da_documents') || '[]');
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    };
    const saveDocs = (list) => {
      try {
        localStorage.setItem('da_documents', JSON.stringify(list));
      } catch { /* ignore */ }
      root.DA_AuthSync?.scheduleSync?.();
    };

    const updateEditorMeta = (statusText) => {
      if (editorWordCount && editorContent) {
        const wc = countWords(editorContent.innerText || '');
        editorWordCount.textContent = `${wc} ${wc === 1 ? 'word' : 'words'}`;
      }
      if (editorStatus && statusText) editorStatus.textContent = statusText;
    };

    const renderDocsList = () => {
      if (!docsList) return;
      const q = (docSearch?.value || '').trim().toLowerCase();
      const docs = loadDocs().filter((d) => !q || String(d.title || '').toLowerCase().includes(q));
      docsList.innerHTML = '';
      if (docs.length === 0) {
        const li = doc.createElement('li');
        li.textContent = 'No saved documents yet.';
        li.style.opacity = '0.7';
        docsList.appendChild(li);
        return;
      }
      docs.forEach((d) => {
        const li = doc.createElement('li');
        li.textContent = d.title || 'Untitled Document';
        li.setAttribute('role', 'option');
        li.addEventListener('click', () => {
          currentDocId = d.id;
          if (docTitle) docTitle.value = d.title || '';
          if (editorContent) editorContent.innerText = d.content || '';
          updateEditorMeta('Loaded');
          root.showToast?.(`Opened "${d.title || 'Untitled'}"`, '📄');
        });
        docsList.appendChild(li);
      });
    };

    editorContent?.addEventListener('input', () => updateEditorMeta('Unsaved'));
    doc.getElementById('btn-new-doc')?.addEventListener('click', () => {
      currentDocId = null;
      if (docTitle) docTitle.value = '';
      if (editorContent) editorContent.innerText = '';
      updateEditorMeta('New draft');
    });
    doc.getElementById('btn-save-doc')?.addEventListener('click', () => {
      const title = (docTitle?.value || '').trim() || 'Untitled Document';
      const content = editorContent?.innerText || '';
      const docs = loadDocs();
      if (currentDocId) {
        const idx = docs.findIndex((d) => d.id === currentDocId);
        if (idx >= 0) {
          docs[idx] = { ...docs[idx], title, content, updatedAt: Date.now() };
        } else {
          docs.unshift({ id: currentDocId, title, content, updatedAt: Date.now() });
        }
      } else {
        currentDocId = `doc_${Date.now()}`;
        docs.unshift({ id: currentDocId, title, content, updatedAt: Date.now() });
      }
      saveDocs(docs);
      renderDocsList();
      updateEditorMeta('Saved');
      root.showToast?.(`Saved "${title}"`, '💾');
    });
    doc.getElementById('btn-export-doc')?.addEventListener('click', () => {
      const title = ((docTitle?.value || 'document').trim().replace(/[^\w\- ]+/g, '')) || 'document';
      const blob = new Blob([editorContent?.innerText || ''], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url;
      a.download = `${title}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    });
    doc.getElementById('btn-toggle-docs-panel')?.addEventListener('click', () => {
      docsPanel?.classList.toggle('hidden');
      renderDocsList();
    });
    doc.getElementById('btn-close-docs-panel')?.addEventListener('click', () => {
      docsPanel?.classList.add('hidden');
    });
    docSearch?.addEventListener('input', renderDocsList);

    // =========================================================================
    // PROGRESS & STREAKS MODAL
    // =========================================================================
    const progressModal = doc.getElementById('progress-modal');
    const openProgress = () => {
      const p = root.DA_Profile?.getProfile?.() || {};
      const cards = typeof root.DA_getFlashcards === 'function' ? root.DA_getFlashcards() : [];
      const mastered = cards.filter((c) => Number(c.srsLevel || 0) >= 3).length;
      const setTxt = (id, val) => {
        const el = doc.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setTxt('stat-words-total', p.readingMetrics?.totalWordsRead || 0);
      setTxt('stat-cards-mastered', mastered);
      const badgesEl = doc.getElementById('stat-badge-list');
      if (badgesEl) {
        const badges = ['🌟 Welcome Explorer'];
        if (p.quizCompleted) badges.push('🎯 Personalized Setup');
        if (cards.length > 0) badges.push('🃏 Card Builder');
        if ((p.readingMetrics?.totalWordsRead || 0) >= 50) badges.push('📖 Active Reader');
        badgesEl.innerHTML = badges
          .map((b) => `<div class="stat-badge-item" style="padding:8px 12px;border:1.5px solid #212121;border-radius:8px;background:#FAF6EE;color:#111827;font-weight:700;">${escapeHtml(b)}</div>`)
          .join('');
      }
      progressModal?.classList.remove('hidden');
    };
    doc.getElementById('btn-view-progress')?.addEventListener('click', openProgress);
    doc.getElementById('close-progress-modal')?.addEventListener('click', () => progressModal?.classList.add('hidden'));

    // =========================================================================
    // FLASHCARDS: CSV Import
    // =========================================================================
    const btnImportCards = doc.getElementById('btn-import-cards');
    if (btnImportCards) {
      const csvInput = doc.createElement('input');
      csvInput.type = 'file';
      csvInput.accept = '.csv,text/csv';
      csvInput.className = 'hidden';
      doc.body.appendChild(csvInput);
      btnImportCards.addEventListener('click', () => csvInput.click());
      csvInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter(Boolean).slice(1);
        let imported = 0;
        lines.forEach((line) => {
          const cols = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
          if (cols[0] && cols[1]) {
            root.dispatchEvent(new root.CustomEvent('add-flashcard', {
              detail: { front: cols[0], back: cols[1], category: cols[2] || 'Imported' }
            }));
            imported++;
          }
        });
        csvInput.value = '';
        root.showToast?.(`Imported ${imported} flashcards!`, '📥');
      });
    }

    // Apply initial docs list & editor word count
    renderDocsList();
    updateEditorMeta('Ready');
  }

  if (typeof root.document !== 'undefined') {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', initWorkspaceFeatures);
    } else {
      initWorkspaceFeatures();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
