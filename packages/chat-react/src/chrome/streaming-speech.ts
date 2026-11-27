/**
 * Streaming TTS chunking.
 *
 * Auto-voice should start speaking as soon as the model has produced a complete
 * sentence — not wait for the whole reply to finish streaming. This module is
 * the pure, shared definition of "what is safe to speak next", so the composer
 * (main chat) and the voice layout (companion / voice pane) cannot drift.
 *
 * The caller tracks how many characters of the turn it has already handed to
 * TTS; this module returns the next unspoken chunk (or null when there is
 * nothing new to say yet).
 */

/** Sentence terminators that end a speakable chunk. */
const TERMINATORS = ['. ', '! ', '? ', '… ', '.\n', '!\n', '?\n', '…\n'];

/**
 * Sentence-ending punctuation that can close a chunk at the very end of the
 * text. While streaming the model may not have emitted the following space yet,
 * so a trailing terminator is still a complete sentence — without this the first
 * sentence is only spoken once the *next* sentence starts, and a single-sentence
 * reply is only spoken after the whole stream finishes.
 */
const END_TERMINATORS = ['.', '!', '?', '…'];

/**
 * Index just past the last complete sentence in `text`, or 0 when there is no
 * complete sentence yet.
 *
 * While streaming we only flush up to a terminator so the listener hears the
 * first sentence while the model is still writing. Once the stream finishes we
 * flush the whole tail. A terminator at the very end of the text counts as a
 * complete sentence — mid-stream it may be growing.
 */
export function lastSentenceBoundary(text: string, streaming: boolean): number {
  let boundary = 0;
  for (const terminator of TERMINATORS) {
    const index = text.lastIndexOf(terminator);
    if (index >= 0) {
      const end = index + terminator.length;
      if (end > boundary) boundary = end;
    }
  }
  if (!streaming) return text.length;
  // A terminator at the very end of the streamed text is a complete sentence.
  // Guard against a decimal point ("3.14") by skipping a trailing period that is
  // immediately preceded by a digit — the model may still be writing the digits.
  const trimmed = text.replace(/\s+$/, '');
  for (const terminator of END_TERMINATORS) {
    if (!trimmed.endsWith(terminator)) continue;
    const end = trimmed.length;
    if (terminator === '.' && /\d$/.test(trimmed.slice(0, end - 1))) continue;
    if (end > boundary) boundary = end;
  }
  return boundary;
}

/**
 * The next unspoken chunk of `text`, starting at `spokenChars`.
 *
 * Returns null when there is nothing new to speak yet (no complete sentence
 * while streaming, or the whole text has already been spoken).
 */
export function nextSpeechChunk(
  text: string,
  spokenChars: number,
  streaming: boolean,
): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const boundary = lastSentenceBoundary(trimmed, streaming);
  if (boundary <= spokenChars) return null;
  const chunk = trimmed.slice(spokenChars, boundary).trim();
  return chunk || null;
}
