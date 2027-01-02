import { useEffect, useRef, useState } from 'react';
import {
  READING_CHECK_PASSAGE,
  compareReadingToPassage,
  buildOfflineVideoAnalysis
} from '../lib/readingCheck.js';
import './VideoReadingCheck.css';

const MAX_VIDEO_MB = 50;

export default function VideoReadingCheck() {
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);

  const [videoFile, setVideoFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [transcript, setTranscript] = useState('');
  const [notes, setNotes] = useState('');
  const [isRecordingSpeech, setIsRecordingSpeech] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch { /* ignore */ }
      }
    };
  }, [videoUrl]);

  const handleFile = (file) => {
    setErrorMsg('');
    if (!file) return;
    if (!file.type || !file.type.startsWith('video/')) {
      setErrorMsg('Please choose a valid video file (MP4, WebM, or MOV).');
      return;
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setErrorMsg(`Video is larger than ${MAX_VIDEO_MB} MB. Please pick a shorter clip.`);
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setVideoDuration(0);
    setAnalysis(null);
  };

  const handleRemoveVideo = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(null);
    setVideoUrl('');
    setVideoDuration(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleListenToPassage = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(READING_CHECK_PASSAGE);
    utt.rate = 0.88;
    window.speechSynthesis.speak(utt);
  };

  const toggleSpeechCapture = () => {
    setErrorMsg('');
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Live speech capture is not supported in this browser. You can type or paste what was read below.');
      return;
    }
    if (isRecordingSpeech && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecordingSpeech(false);
      return;
    }
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    let finalChunk = transcript ? `${transcript.trim()} ` : '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalChunk += `${event.results[i][0].transcript} `;
        } else {
          interim += event.results[i][0].transcript;
        }
      }
      setTranscript(`${finalChunk}${interim}`.trim());
    };
    rec.onerror = () => setIsRecordingSpeech(false);
    rec.onend = () => setIsRecordingSpeech(false);

    recognitionRef.current = rec;
    try {
      rec.start();
      setIsRecordingSpeech(true);
    } catch {
      setIsRecordingSpeech(false);
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    if (!videoFile && !transcript.trim()) {
      setErrorMsg('Please upload a reading video or capture/type the words read first.');
      return;
    }

    setIsAnalyzing(true);
    const metrics = compareReadingToPassage(READING_CHECK_PASSAGE, transcript, videoDuration);

    let aiText = '';
    let usedServerAI = false;

    try {
      const prompt = [
        'A user just completed a short read-aloud video reading check on the Dyslexia Assistant landing page.',
        `Target passage: "${READING_CHECK_PASSAGE}"`,
        `Video uploaded: ${videoFile ? `${videoFile.name} (${Math.round(videoDuration || 0)}s)` : 'No'}`,
        transcript.trim()
          ? `Transcript of reading: "${transcript.trim()}"`
          : 'Transcript: Not provided (user only uploaded video locally).',
        transcript.trim()
          ? `Detected metrics: ${metrics.matchedCount}/${metrics.totalWords} words matched (${metrics.accuracy}%), WPM: ${metrics.wpm || 'unknown'}, missed/tricky words: ${metrics.missedWords.join(', ') || 'none'}.`
          : '',
        notes.trim() ? `User notes on pauses/confusions: "${notes.trim()}"` : '',
        'Give a warm, encouraging, non-medical analysis in 3-4 short bullet points: (1) praise their effort, (2) highlight any tricky words/patterns with syllable dots (e.g. gar·den), and (3) suggest which Dyslexia Assistant workspace tools will help them most. Do NOT diagnose dyslexia.'
      ].filter(Boolean).join('\n');

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: 'You are Lexi, an empathetic, dyslexia-friendly reading coach. Keep answers concise, clear, encouraging, and strictly non-medical.'
            },
            { role: 'user', content: prompt }
          ],
          temperature: 0.6,
          max_tokens: 450
        })
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) {
          aiText = text.trim();
          usedServerAI = true;
        }
      }
    } catch {
      // Fallback cleanly to local coaching engine
    }

    if (!aiText) {
      aiText = buildOfflineVideoAnalysis(metrics, Boolean(videoFile), notes);
    }

    const resultPayload = {
      metrics,
      aiText,
      usedServerAI,
      hasVideo: Boolean(videoFile),
      videoName: videoFile?.name || '',
      videoDuration: Math.round(videoDuration || 0),
      completedAt: Date.now()
    };

    setAnalysis(resultPayload);
    setIsAnalyzing(false);

    try {
      window.localStorage.setItem('da_video_reading_analysis', JSON.stringify({
        accuracy: metrics.accuracy,
        wpm: metrics.wpm,
        missedWords: metrics.missedWords,
        videoDuration: resultPayload.videoDuration,
        completedAt: resultPayload.completedAt
      }));
    } catch { /* ignore */ }
  };

  const wordCount = READING_CHECK_PASSAGE.trim().split(/\s+/).length;

  return (
    <section className="vrc-section" id="video-check" aria-labelledby="vrc-heading">
      <div className="vrc-inner">
        <div className="vrc-header">
          <span className="vrc-eyebrow">🎥 Deeper AI Reading Check</span>
          <h2 className="vrc-title" id="vrc-heading">
            Read a Short Passage on Video
          </h2>
          <p className="vrc-subtitle">
            Record yourself reading this short passage and upload the clip so Lexi AI can better understand your pace, pauses, and tricky words — all right here on the home page.
          </p>
        </div>

        <div className="vrc-grid">
          {/* LEFT: Short Passage Card */}
          <div className="vrc-card">
            <div className="vrc-card-label">
              <span>Step 1 · Read This Short Passage</span>
              <span className="vrc-word-badge">{wordCount} words</span>
            </div>
            <p className="vrc-passage">{READING_CHECK_PASSAGE}</p>
            <div className="vrc-passage-actions">
              <button
                type="button"
                className="vrc-btn-small"
                onClick={handleListenToPassage}
                aria-label="Listen to the short passage read aloud"
              >
                🔊 Hear Passage First
              </button>
              <button
                type="button"
                className={`vrc-btn-small${isRecordingSpeech ? ' active' : ''}`}
                onClick={toggleSpeechCapture}
                aria-pressed={isRecordingSpeech}
              >
                {isRecordingSpeech ? '⏹ Stop Speech Capture' : '🎙 Capture Speech (Optional)'}
              </button>
            </div>
          </div>

          {/* RIGHT: Video Upload & Notes Card */}
          <div className="vrc-card">
            <div className="vrc-card-label">
              <span>Step 2 · Upload Your Video</span>
              <span className="vrc-word-badge">Max {MAX_VIDEO_MB} MB</span>
            </div>

            {!videoUrl ? (
              <div
                className={`vrc-dropzone${isDragging ? ' dragging' : ''}`}
                role="button"
                tabIndex={0}
                aria-label="Upload a video of yourself reading the passage"
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleFile(e.dataTransfer?.files?.[0]);
                }}
              >
                <span style={{ fontSize: '1.8rem' }} aria-hidden="true">📹</span>
                <span className="vrc-dropzone-title">Click to choose or drop your video here</span>
                <span className="vrc-dropzone-hint">Supports MP4, WebM, MOV</span>
              </div>
            ) : (
              <div className="vrc-video-preview-wrap">
                <video
                  className="vrc-video-preview"
                  src={videoUrl}
                  controls
                  onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration || 0)}
                />
                <div className="vrc-file-meta">
                  <span>
                    <strong>{videoFile?.name}</strong>
                    {videoDuration > 0 ? ` · ${Math.round(videoDuration)}s` : ''}
                  </span>
                  <button type="button" className="vrc-btn-small" onClick={handleRemoveVideo}>
                    Remove
                  </button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              style={{ display: 'none' }}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            <div>
              <label className="vrc-field-label" htmlFor="vrc-transcript-input">
                Spoken Transcript (optional — auto-fills with Capture Speech)
              </label>
              <textarea
                id="vrc-transcript-input"
                className="vrc-textarea"
                placeholder="Type or capture what was read aloud for word-by-word AI feedback..."
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
              />
            </div>

            <div>
              <label className="vrc-field-label" htmlFor="vrc-notes-input">
                Notes on pauses or tricky moments (optional)
              </label>
              <textarea
                id="vrc-notes-input"
                className="vrc-textarea"
                style={{ minHeight: 54 }}
                placeholder="e.g., paused on 'friendly', swapped b/d on 'beside'..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <p className="vrc-privacy-note">
              🔒 Privacy first: Your video stays on your device for local preview. Only the optional transcript and notes are analyzed by Lexi AI.
            </p>

            {errorMsg && <p className="vrc-error" role="alert">{errorMsg}</p>}

            <button
              type="button"
              id="btn-vrc-analyze"
              className="vrc-analyze-btn"
              onClick={handleAnalyze}
              disabled={isAnalyzing}
            >
              {isAnalyzing ? 'Analyzing with Lexi AI…' : '✨ Analyze Reading with Lexi AI'}
            </button>
          </div>
        </div>

        {/* ANALYSIS RESULT */}
        {analysis && (
          <div className="vrc-result-card" id="vrc-analysis-result" role="region" aria-live="polite">
            <div className="vrc-card-label">
              <span>Lexi AI Reading Analysis</span>
              <span className="vrc-word-badge">{analysis.usedServerAI ? 'Lexi AI' : 'Local Coach'}</span>
            </div>

            <div className="vrc-metrics-row">
              {analysis.metrics.spokenCount > 0 && (
                <>
                  <span className="vrc-metric-pill">
                    Word Match: {analysis.metrics.matchedCount}/{analysis.metrics.totalWords} ({analysis.metrics.accuracy}%)
                  </span>
                  {analysis.metrics.wpm > 0 && (
                    <span className="vrc-metric-pill">
                      Pace: ~{analysis.metrics.wpm} WPM
                    </span>
                  )}
                  {analysis.metrics.missedWords.length > 0 && (
                    <span className="vrc-metric-pill warn">
                      Practice: {analysis.metrics.missedWords.slice(0, 4).join(', ')}
                    </span>
                  )}
                </>
              )}
              {analysis.hasVideo && (
                <span className="vrc-metric-pill">
                  Video Ready{analysis.videoDuration > 0 ? ` (${analysis.videoDuration}s)` : ''}
                </span>
              )}
            </div>

            <div className="vrc-result-body">{analysis.aiText}</div>

            <p className="vrc-disclaimer">
              Note: This reading check is an assistive comfort estimate to help Lexi personalize your tools — it is not a medical diagnosis. Your summary is saved locally for your workspace.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
