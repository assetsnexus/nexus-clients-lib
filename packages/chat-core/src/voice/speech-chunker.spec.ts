import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEECH_CHUNKING_CONFIG,
  nextSpeechChunk,
  splitSpeechChunks,
} from './speech-chunker.js';

describe('splitSpeechChunks', () => {
  it('splits on paragraphs and keeps character ranges', () => {
    const text = 'First paragraph.\n\nSecond paragraph.';
    const chunks = splitSpeechChunks(text);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({ from: 0, kind: 'paragraph', skip: false });
    expect(chunks[0]!.text).toContain('First paragraph.');
    expect(chunks[1]!.text).toContain('Second paragraph.');
    expect(chunks[1]!.from).toBeGreaterThan(chunks[0]!.to - 1);
  });

  it('skips markdown tables', () => {
    const text = 'Intro.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nOutro.';
    const chunks = splitSpeechChunks(text);
    const table = chunks.find((chunk) => chunk.kind === 'table');
    expect(table?.skip).toBe(true);
    expect(chunks.filter((chunk) => !chunk.skip).map((chunk) => chunk.text.trim())).toEqual([
      'Intro.',
      'Outro.',
    ]);
  });

  it('skips fenced code blocks', () => {
    const text = 'Before.\n\n```ts\nconst x = 1;\n```\n\nAfter.';
    const chunks = splitSpeechChunks(text);
    expect(chunks.some((chunk) => chunk.kind === 'code' && chunk.skip)).toBe(true);
  });

  it('honours a custom skip rule', () => {
    const chunks = splitSpeechChunks('Keep this.\n\nSkip this.', {
      rules: [{ id: 'skip-word', skip: (chunk) => chunk.text.includes('Skip') }],
    });
    expect(chunks.find((chunk) => chunk.text.includes('Skip'))?.skip).toBe(true);
    expect(chunks.find((chunk) => chunk.text.includes('Keep'))?.skip).toBe(false);
  });
});

describe('nextSpeechChunk', () => {
  it('returns a complete paragraph while streaming', () => {
    const text = 'First paragraph.\n\nSecond is still being written';
    const chunk = nextSpeechChunk(text, 0, true);
    expect(chunk?.text).toContain('First paragraph.');
    expect(chunk?.to).toBeLessThan(text.length);
  });

  it('falls back to a sentence when no paragraph is complete', () => {
    const chunk = nextSpeechChunk('One sentence. Another is still', 0, true, {
      enabled: true,
      rules: [],
      minChunkChars: 1,
    });
    expect(chunk?.text).toBe('One sentence.');
  });

  it('waits for a minimum chunk size while streaming', () => {
    // A short complete sentence is held back until enough text accumulates.
    expect(nextSpeechChunk('One sentence. Another is still', 0, true)).toBeNull();
  });

  it('returns null while streaming with no complete unit', () => {
    expect(nextSpeechChunk('Still typing', 0, true)).toBeNull();
  });

  it('returns the remaining tail once the stream finishes', () => {
    const text = 'First.\n\nSecond.';
    const first = nextSpeechChunk(text, 0, false);
    expect(first?.text).toContain('First.');
    const second = nextSpeechChunk(text, first!.to, false);
    expect(second?.text).toContain('Second.');
    expect(nextSpeechChunk(text, text.length, false)).toBeNull();
  });

  it('falls back to the legacy whole-tail behaviour when chunking is disabled', () => {
    const text = 'One. Two. Three.';
    const chunk = nextSpeechChunk(text, 0, false, {
      enabled: false,
      rules: [],
      minChunkChars: 160,
    });
    expect(chunk?.text).toBe(text);
  });

  it('ships a default-on config', () => {
    expect(DEFAULT_SPEECH_CHUNKING_CONFIG.enabled).toBe(true);
    expect(DEFAULT_SPEECH_CHUNKING_CONFIG.parallel).toBe(true);
    expect(DEFAULT_SPEECH_CHUNKING_CONFIG.highlight).toBe(true);
    expect(DEFAULT_SPEECH_CHUNKING_CONFIG.minChunkChars).toBe(160);
  });
});
