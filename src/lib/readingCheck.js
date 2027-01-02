/**
 * Short passage & reading-comparison utilities for the Landing Page
 * Video Reading Check feature.
 */

export const READING_CHECK_PASSAGE =
  'One bright morning, Maya took her little boat to the quiet garden pond. She met a friendly duck beside the big willow tree. Together they watched the smooth water ripple and saw tiny clouds drift slowly across the soft blue sky.';

function normalizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Compares a spoken/transcribed reading attempt against the target passage.
 * Returns matched count, missed words, accuracy %, and estimated WPM.
 */
export function compareReadingToPassage(passage, transcript, durationSeconds = 0) {
  const targetWords = normalizeWords(passage);
  const spokenWords = normalizeWords(transcript);

  if (targetWords.length === 0) {
    return { totalWords: 0, spokenCount: spokenWords.length, matchedCount: 0, missedWords: [], accuracy: 0, wpm: 0 };
  }

  // Bag-of-words greedy matching with order bonus (resilient to minor skips)
  const spokenPool = new Map();
  for (const w of spokenWords) {
    spokenPool.set(w, (spokenPool.get(w) || 0) + 1);
  }

  const missedWords = [];
  let matchedCount = 0;

  for (const w of targetWords) {
    const remaining = spokenPool.get(w) || 0;
    if (remaining > 0) {
      matchedCount++;
      spokenPool.set(w, remaining - 1);
    } else {
      missedWords.push(w);
    }
  }

  const uniqueMissed = [...new Set(missedWords)].slice(0, 12);
  const accuracy = Math.round((matchedCount / targetWords.length) * 100);
  const wpm = durationSeconds > 3 ? Math.round((spokenWords.length / durationSeconds) * 60) : 0;

  return {
    totalWords: targetWords.length,
    spokenCount: spokenWords.length,
    matchedCount,
    missedWords: uniqueMissed,
    accuracy,
    wpm
  };
}

/**
 * Local fallback analysis when the server-side AI endpoint is unavailable.
 */
export function buildOfflineVideoAnalysis(metrics, hasVideo, notes = '') {
  const lines = [];

  if (metrics.spokenCount > 0) {
    lines.push(
      `You matched **${metrics.matchedCount} of ${metrics.totalWords}** words (${metrics.accuracy}% word match)` +
      (metrics.wpm > 0 ? ` at about **${metrics.wpm} words per minute**.` : '.')
    );
    if (metrics.missedWords.length > 0) {
      lines.push(
        `A few words stood out for gentle practice: **${metrics.missedWords.slice(0, 5).join(', ')}**. Try breaking them into syllables or hearing them aloud in the Reader.`
      );
    } else {
      lines.push('Every word in the passage came through smoothly — great reading flow!');
    }
  } else if (hasVideo) {
    lines.push(
      'Your video is loaded locally and saved for your session. For word-by-word AI coaching, add a quick note or use **Capture Speech** while playing or reading the passage.'
    );
  }

  if (notes && notes.trim()) {
    lines.push(`We also noted your observation: *"${notes.trim().slice(0, 160)}"*.`);
  }

  lines.push(
    'Recommended next step: open the **Workspace** to practice with your calming tint, Bionic Reading, and Read-Aloud pacing.'
  );

  return lines.join('\n\n');
}
