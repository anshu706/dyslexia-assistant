import test from 'node:test';
import assert from 'node:assert/strict';
import {
  READING_CHECK_PASSAGE,
  compareReadingToPassage,
  buildOfflineVideoAnalysis
} from '../src/lib/readingCheck.js';

test('READING_CHECK_PASSAGE is short and approachable (30-60 words)', () => {
  const words = READING_CHECK_PASSAGE.trim().split(/\s+/);
  assert.ok(words.length >= 30 && words.length <= 60, `Expected 30-60 words, got ${words.length}`);
});

test('compareReadingToPassage computes exact match, missed words, accuracy, and WPM', () => {
  const perfect = compareReadingToPassage(READING_CHECK_PASSAGE, READING_CHECK_PASSAGE, 20);
  assert.equal(perfect.accuracy, 100);
  assert.equal(perfect.missedWords.length, 0);
  assert.ok(perfect.wpm > 0);

  const partial = compareReadingToPassage(
    'One bright morning Maya took her boat to the quiet garden.',
    'One bright morning Maya took her to the garden.',
    10
  );
  assert.equal(partial.matchedCount, 9);
  assert.equal(partial.totalWords, 11);
  assert.deepEqual(partial.missedWords, ['boat', 'quiet']);
});

test('buildOfflineVideoAnalysis gives encouraging fallback coaching', () => {
  const metrics = compareReadingToPassage(
    'Maya saw a friendly duck beside the tree.',
    'Maya saw a duck the tree.',
    8
  );
  const text = buildOfflineVideoAnalysis(metrics, true, 'paused on friendly');
  assert.match(text, /friendly/);
  assert.match(text, /beside/);
  assert.match(text, /paused on friendly/);
});
