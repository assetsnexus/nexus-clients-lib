/**
 * Speech chunking for streamed replies.
 *
 * A long agent reply should not be spoken as one giant TTS job: the listener
 * waits for the whole stream, then waits for one huge synthesis, then hears one
 * long file. Instead the reply is cut into speakable chunks as it streams, each
 * chunk is synthesised as soon as it is complete, and playback follows in order.
 *
 * This module is the pure, shared definition of *where to cut* and *what to
 * skip*, so the React and Vue clients (and SDK users) share one policy:
 *
 *  - default cut: paragraphs (`\n\n`), falling back to sentences while a
 *    paragraph is still incomplete;
 *  - default skip: markdown tables and fenced code blocks (agents emit these
 *    often, and reading a table aloud is noise);
 *  - every chunk carries its character range so a client can highlight the
 *    section that is queued / playing / done.
 *
 * The config is optional and default-on. A client that disables chunking keeps
 * the legacy "speak the whole reply" behaviour.
 */

import { lastSentenceBoundary } from './streaming-speech.js';

export type SpeechChunkKind = 'paragraph' | 'sentence' | 'table' | 'code' | 'heading' | 'list';

export type SpeechChunk = {
  text: string;
  /** Character range in the turn text (inclusive start, exclusive end). */
  from: number;
  to: number;
  kind: SpeechChunkKind;
  /** Skip this chunk for TTS (still advances the cursor / highlights). */
  skip: boolean;
};

export type SpeechCutRule = {
  id: string;
  /** Return true when this chunk should not be spoken. */
  skip?: (chunk: SpeechChunk) => boolean;
  /** Optional custom splitter; return null to fall back to the default policy. */
  split?: (text: string) => SpeechChunk[] | null;
};

export type SpeechChunkingConfig = {
  /** Cut the reply into chunks (default true). */
  enabled: boolean;
  /**
   * Start the next chunk's TTS while the previous one is still playing
   * (default true). The queue currently plays sequentially; this flag is
   * carried so a client can opt into a future parallel synthesis rail.
   */
  parallel: boolean;
  /** Extra/replacement cut rules. Defaults are always applied first. */
  rules: SpeechCutRule[];
  /** Emit chunk progress so the UI can highlight the spoken sections. */
  highlight: boolean;
  /**
   * Minimum characters to accumulate before cutting on a sentence while
   * streaming (default 160). A paragraph boundary always cuts immediately.
   * Keeps a token-by-token stream from producing one chunk per sentence.
   */
  minChunkChars: number;
};

/** A markdown table row: `| a | b |` (optionally without the leading pipe). */
function isTableLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('|') && trimmed.endsWith('|');
}

/** A fenced code block delimiter (``` or ~~~). */
function isFence(line: string): boolean {
  return /^\s*(```|~~~)/.test(line);
}

function classifyChunk(text: string, from: number, to: number): SpeechChunk {
  const body = text.slice(from, to).trim();
  const lines = body.split('\n').filter((line) => line.trim());
  const tableLines = lines.filter(isTableLine).length;
  if (lines.length > 0 && tableLines === lines.length) {
    return { text: body, from, to, kind: 'table', skip: true };
  }
  if (lines.some(isFence)) {
    return { text: body, from, to, kind: 'code', skip: true };
  }
  if (lines.length === 1 && /^\s*#{1,6}\s/.test(lines[0]!)) {
    return { text: body, from, to, kind: 'heading', skip: false };
  }
  if (lines.length > 0 && lines.every((line) => /^\s*([-*+]|\d+[.)])\s/.test(line))) {
    return { text: body, from, to, kind: 'list', skip: false };
  }
  return { text: body, from, to, kind: 'paragraph', skip: false };
}

function applyRules(chunk: SpeechChunk, rules: readonly SpeechCutRule[]): SpeechChunk {
  for (const rule of rules) {
    try {
      if (rule.skip?.(chunk)) return { ...chunk, skip: true };
    } catch {
      /* a broken rule must not break speech */
    }
  }
  return chunk;
}

/**
 * Split a complete text into chunks. Paragraphs are the primary unit; a very
 * long paragraph is further split on sentence boundaries so one huge block does
 * not become one huge TTS job.
 */
export function splitSpeechChunks(
  text: string,
  config: Pick<SpeechChunkingConfig, 'rules'> = { rules: [] },
): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  const push = (from: number, to: number) => {
    if (to <= from) return;
    const chunk = applyRules(classifyChunk(text, from, to), config.rules);
    if (chunk.text.trim()) chunks.push(chunk);
  };

  let cursor = 0;
  while (cursor < text.length) {
    const paragraphEnd = text.indexOf('\n\n', cursor);
    const end = paragraphEnd >= 0 ? paragraphEnd + 2 : text.length;
    // A paragraph longer than ~600 chars is split on sentence boundaries.
    if (end - cursor > 600) {
      let sentenceCursor = cursor;
      while (sentenceCursor < end) {
        const boundary = lastSentenceBoundary(text.slice(sentenceCursor, end), false);
        const next = boundary > 0 ? sentenceCursor + boundary : end;
        push(sentenceCursor, next);
        sentenceCursor = next;
      }
    } else {
      push(cursor, end);
    }
    cursor = end;
  }
  return chunks;
}

/**
 * The next chunk to speak, starting at `spokenChars`.
 *
 * While streaming, only a complete paragraph (or, failing that, a complete
 * sentence) is returned so the listener hears the reply as it is written. Once
 * the stream finishes the remaining tail is returned in paragraph-sized chunks.
 */
export function nextSpeechChunk(
  text: string,
  spokenChars: number,
  streaming: boolean,
  config: Pick<SpeechChunkingConfig, 'enabled' | 'rules' | 'minChunkChars'> = {
    enabled: true,
    rules: [],
    minChunkChars: 160,
  },
): SpeechChunk | null {
  if (!config.enabled) {
    // Legacy behaviour: one sentence while streaming, the whole tail when done.
    const boundary = lastSentenceBoundary(text, streaming);
    if (boundary <= spokenChars) return null;
    const chunk = applyRules(
      classifyChunk(text, spokenChars, boundary),
      config.rules,
    );
    return chunk.text.trim() ? chunk : null;
  }

  const rest = text.slice(spokenChars);
  if (!rest.trim()) return null;

  if (!streaming) {
    const [first] = splitSpeechChunks(rest, config);
    if (!first) return null;
    return { ...first, from: spokenChars + first.from, to: spokenChars + first.to };
  }

  // Streaming: prefer a complete paragraph, else a complete sentence.
  const paragraphEnd = rest.indexOf('\n\n');
  if (paragraphEnd >= 0) {
    const to = spokenChars + paragraphEnd + 2;
    const chunk = applyRules(classifyChunk(text, spokenChars, to), config.rules);
    return chunk.text.trim() ? chunk : null;
  }
  const boundary = lastSentenceBoundary(rest, true);
  if (boundary <= 0) return null;
  // Wait until enough text accumulates so a token-by-token stream does not
  // produce one chunk per sentence. A paragraph boundary above always cuts.
  if (boundary < Math.max(1, config.minChunkChars)) return null;
  const to = spokenChars + boundary;
  const chunk = applyRules(classifyChunk(text, spokenChars, to), config.rules);
  return chunk.text.trim() ? chunk : null;
}

/** Default config: chunking on, parallel synthesis preferred, tables/code skipped. */
export const DEFAULT_SPEECH_CHUNKING_CONFIG: SpeechChunkingConfig = {
  enabled: true,
  parallel: true,
  rules: [],
  highlight: true,
  minChunkChars: 160,
};
