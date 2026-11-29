import { describe, expect, it, beforeEach } from 'vitest';
import {
  chatPromptToPrefillMessage,
  forwardChatPrompt,
  hasChatPromptForwarder,
  registerChatPromptForwarder,
  resetChatPromptForwarderForTests,
  resolvePromptTarget,
} from './prompt-forward.js';

describe('prompt forwarding rail', () => {
  beforeEach(() => resetChatPromptForwarderForTests());

  it('queues a prompt until chat registers, then drains it once', () => {
    expect(hasChatPromptForwarder()).toBe(false);
    expect(forwardChatPrompt({ text: 'hello', source: 'canvas' })).toEqual({ queued: true });

    const seen: string[] = [];
    registerChatPromptForwarder((req) => { seen.push(req.text); });
    expect(seen).toEqual(['hello']);
    expect(hasChatPromptForwarder()).toBe(true);

    // Not replayed on a second registration.
    registerChatPromptForwarder(() => undefined);
    expect(seen).toEqual(['hello']);
  });

  it('delivers immediately when a forwarder exists', () => {
    const seen: Array<{ text: string; contactId?: string }> = [];
    registerChatPromptForwarder((req) => { seen.push({ text: req.text, contactId: req.contactId }); });
    expect(forwardChatPrompt({ text: 'hi', contactId: 'c1' })).toEqual({ queued: false });
    expect(seen).toEqual([{ text: 'hi', contactId: 'c1' }]);
  });

  it('resolves the target: contact > agent > preferred agent', () => {
    expect(resolvePromptTarget({ text: 'x', contactId: 'c', agentId: 'a', preferredAgentId: 'p' })).toBe('c');
    expect(resolvePromptTarget({ text: 'x', agentId: 'a', preferredAgentId: 'p' })).toBe('a');
    expect(resolvePromptTarget({ text: 'x', preferredAgentId: 'p' })).toBe('p');
    expect(resolvePromptTarget({ text: 'x' })).toBeUndefined();
  });

  it('applies the preferred agent as the contactId', () => {
    const seen: Array<string | undefined> = [];
    registerChatPromptForwarder((req) => { seen.push(req.contactId); });
    forwardChatPrompt({ text: 'x', preferredAgentId: 'own-agent' });
    expect(seen).toEqual(['own-agent']);
  });

  it('ignores blank prompts', () => {
    const seen: string[] = [];
    registerChatPromptForwarder((req) => { seen.push(req.text); });
    expect(forwardChatPrompt({ text: '   ' })).toEqual({ queued: false });
    expect(seen).toEqual([]);
  });

  it('stops delivering after the forwarder is unregistered', () => {
    const seen: string[] = [];
    const off = registerChatPromptForwarder((req) => { seen.push(req.text); });
    off();
    expect(hasChatPromptForwarder()).toBe(false);
    expect(forwardChatPrompt({ text: 'later' })).toEqual({ queued: true });
    expect(seen).toEqual([]);
  });

  it('maps a request onto the prefillComposer host message', () => {
    expect(chatPromptToPrefillMessage({ text: 'hi', contactId: 'c1' })).toEqual({
      type: 'prefillComposer',
      text: 'hi',
      contactId: 'c1',
    });
    expect(chatPromptToPrefillMessage({ text: 'hi' })).toEqual({ type: 'prefillComposer', text: 'hi' });
  });
});
