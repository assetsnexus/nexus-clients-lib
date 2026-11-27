import { voiceActivityStore, type VoiceActivityStore } from '@nexus/chat-core';
import { useVoiceActivity } from '../hooks/useVoiceActivity.js';

/**
 * Compact per-conversation voice affordance for the conversation list.
 *
 * - Inactive (auto-voice off): renders nothing. The row stays compact; the
 *   user enables auto-voice from the main chat's own toggle.
 * - Active while the agent is speaking: a highlighted speaker icon. Clicking it
 *   cancels playback.
 * - Active but idle: a speaker icon that disables auto-voice for this
 *   conversation.
 *
 * TTS is optional: when the client never enables it the icon is absent and
 * nothing else changes. The icon is event-driven through the shared
 * `voiceActivityStore`, so a toggle in one window is reflected in every window
 * (and in the chat surface) without a reload.
 */
export function VoiceActivityIcon({
  conversationId,
  title,
  store = voiceActivityStore,
}: {
  conversationId: string;
  title?: string;
  /** Override the shared store (tests / an isolated app instance). */
  store?: VoiceActivityStore;
}) {
  const activity = useVoiceActivity(conversationId, store);
  const speaking = activity.speaking;
  const enabled = activity.autoVoice;
  // A disabled toggle is noise in a cramped list row; the main chat owns the
  // enable affordance. Keep the icon only while it is useful (on or speaking).
  if (!enabled && !speaking) return null;

  const label = speaking
    ? 'Agent is speaking — click to stop'
    : enabled
      ? 'Auto voice is on — click to turn off'
      : 'Auto voice is off — click to turn on';

  return (
    <button
      type="button"
      className={`nexus-chat__voice-icon${speaking ? ' is-speaking' : ''}${enabled ? ' is-on' : ''}`}
      title={title ?? label}
      aria-label={label}
      aria-pressed={enabled}
      onClick={(event) => {
        event.stopPropagation();
        if (speaking) {
          store.cancelSpeech(conversationId);
          return;
        }
        store.setAutoVoice(conversationId, !enabled);
      }}
    >
      <span aria-hidden>{speaking ? '🔊' : enabled ? '🔉' : '🔇'}</span>
    </button>
  );
}
