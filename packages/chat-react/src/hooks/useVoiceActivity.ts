import { useEffect, useState } from 'react';
import {
  voiceActivityStore,
  type VoiceActivityState,
  type VoiceActivityStore as VoiceActivityStoreType,
} from '@nexus/chat-core';

/**
 * Subscribe to per-conversation voice activity.
 *
 * TTS is optional: a client that never enables it simply never sees events, so
 * the returned state stays at the neutral default. The hook is event-driven —
 * it re-renders only when an event for this conversation arrives, not on every
 * unrelated voice event.
 */
export function useVoiceActivity(
  conversationId: string | null | undefined,
  store: VoiceActivityStoreType = voiceActivityStore,
): VoiceActivityState {
  const [state, setState] = useState<VoiceActivityState>(() =>
    conversationId
      ? store.getState(conversationId)
      : {
          conversationId: '',
          autoVoice: false,
          speaking: false,
          source: null,
          agentId: null,
          turnId: null,
          text: null,
          audioUrl: null,
          chunk: null,
        },
  );

  useEffect(() => {
    if (!conversationId) return;
    setState(store.getState(conversationId));
    const unsubscribe = store.subscribe((event) => {
      if (event.conversationId !== conversationId) return;
      setState(store.getState(conversationId));
    });
    return unsubscribe;
  }, [conversationId, store]);

  return state;
}
