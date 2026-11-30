import { describe, expect, it } from 'vitest';
import { CHAT_COMMAND_CAPABILITIES, chatCommandsFor } from './capabilities.js';

describe('chat command capabilities', () => {
  it('includes the TTS/STT commands in the voice capability', () => {
    expect(CHAT_COMMAND_CAPABILITIES.voice).toContain('anx.inference.tts.create');
    expect(CHAT_COMMAND_CAPABILITIES.voice).toContain('anx.inference.tts.voices.list');
    expect(CHAT_COMMAND_CAPABILITIES.voice).toContain('anx.inference.stt.create');
    expect(CHAT_COMMAND_CAPABILITIES.voice).toContain('anx.inference.stt.live-session.create');
    expect(CHAT_COMMAND_CAPABILITIES.voice).toContain('anx.inference.stt.models.list');
  });

  it('flattens and de-duplicates capabilities', () => {
    const commands = chatCommandsFor('chat', 'voice');
    expect(commands).toContain('anx.communicate.message.send');
    expect(commands).toContain('anx.inference.tts.create');
    expect(new Set(commands).size).toBe(commands.length);
  });
});
