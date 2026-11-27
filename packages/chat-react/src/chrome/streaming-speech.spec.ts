import { describe, expect, it } from 'vitest';
import { lastSentenceBoundary, nextSpeechChunk } from './streaming-speech.js';

describe('lastSentenceBoundary', () => {
  it('returns 0 when there is no complete sentence yet', () => {
    expect(lastSentenceBoundary('Hello there', true)).toBe(0);
  });

  it('returns the end of the last complete sentence while streaming', () => {
    expect(lastSentenceBoundary('Hello there. How are you', true)).toBe(13);
  });

  it('returns the whole text when the stream has finished', () => {
    expect(lastSentenceBoundary('Hello there. How are you', false)).toBe(24);
  });

  it('handles newline terminators', () => {
    expect(lastSentenceBoundary('First line.\nSecond line', true)).toBe(12);
  });

  it('handles ellipsis terminators', () => {
    expect(lastSentenceBoundary('Well… maybe', true)).toBe(6);
  });
});

describe('nextSpeechChunk', () => {
  it('returns null when nothing is complete yet', () => {
    expect(nextSpeechChunk('Hello there', 0, true)).toBeNull();
  });

  it('returns the first complete sentence while streaming', () => {
    expect(nextSpeechChunk('Hello there. How are you', 0, true)).toBe('Hello there.');
  });

  it('returns the next unspoken sentence', () => {
    expect(nextSpeechChunk('Hello there. How are you', 13, true)).toBeNull();
  });

  it('returns the tail once the stream finishes', () => {
    expect(nextSpeechChunk('Hello there. How are you', 13, false)).toBe('How are you');
  });

  it('returns null when the whole text has been spoken', () => {
    expect(nextSpeechChunk('Hello there. How are you', 24, false)).toBeNull();
  });

  it('trims leading whitespace from the chunk', () => {
    expect(nextSpeechChunk('Hello there.  How are you', 13, false)).toBe('How are you');
  });
});
