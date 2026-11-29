import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { forwardChatPrompt } from '@nexus/chat-core';
import {
  LATEST_TARGET,
  PromptForwardDialog,
  type PromptForwardTarget,
} from './PromptForwardDialog.js';

export type PromptForwardButtonProps = {
  /** Prompt inserted into the chat composer (never sent automatically). */
  prompt: string;
  /**
   * Client-side default destination, e.g. a Nexus app's own app agent. The main
   * button routes here; the gear opens the full picker.
   */
  preferredAgentId?: string;
  preferredAgentLabel?: string;
  /** Recent conversations / agents offered by the gear picker. */
  targets?: PromptForwardTarget[];
  label?: string;
  /** Provenance for logs (canvas, oauth-app, …). */
  source?: string;
  disabled?: boolean;
  /** Called after the prompt is queued/delivered (e.g. navigate to chat). */
  onForwarded?: (target: PromptForwardTarget) => void;
  className?: string;
  style?: CSSProperties;
};

/**
 * Reusable "forward this prompt to Nexus chat" control.
 *
 * - main click → preferred agent (if configured) or the latest conversation;
 * - split gear → the same picker as "new message": latest, recent conversations,
 *   or an agent (a new/resumed thread), carrying the prompt into the composer.
 *
 * Delivery goes through the framework-free `forwardChatPrompt` rail, so the
 * button works in the portal, the desktop app, mobile and Nexus OAuth apps
 * without embedding chat state.
 */
export function PromptForwardButton({
  prompt,
  preferredAgentId,
  preferredAgentLabel,
  targets = [],
  label = 'Edit with AI',
  source,
  disabled = false,
  onForwarded,
  className,
  style,
}: PromptForwardButtonProps) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const forward = useCallback(
    (target: PromptForwardTarget) => {
      if (!prompt.trim()) return;
      forwardChatPrompt({
        text: prompt,
        ...(source ? { source } : {}),
        ...(target.id ? { contactId: target.id } : {}),
      });
      onForwarded?.(target);
    },
    [prompt, source, onForwarded],
  );

  const onMainClick = useCallback(() => {
    if (preferredAgentId) {
      forward({ kind: 'agent', id: preferredAgentId, label: preferredAgentLabel ?? 'App agent' });
      return;
    }
    forward(LATEST_TARGET);
  }, [preferredAgentId, preferredAgentLabel, forward]);

  // The gear picker always offers the client-side preferred agent when set, so
  // a Nexus app with its own app agent gives users "latest vs own agent" even
  // when the host supplies no recent-conversation targets.
  const pickerTargets = useMemo(() => {
    const rows = [...targets];
    if (preferredAgentId && !rows.some((row) => row.id === preferredAgentId)) {
      rows.unshift({
        kind: 'agent',
        id: preferredAgentId,
        label: preferredAgentLabel ?? 'App agent',
      });
    }
    return rows;
  }, [targets, preferredAgentId, preferredAgentLabel]);

  const bg = 'var(--nx-surface-alt, #1a232c)';
  const border = 'var(--nx-border-soft, #2a3642)';
  const text = 'var(--nx-text, #e8eef6)';
  const btn: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    height: 26,
    padding: '0 9px',
    border: `1px solid ${border}`,
    background: bg,
    color: text,
    font: 'inherit',
    fontSize: 11,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.55 : 1,
  };

  return (
    <span
      className={className}
      style={{ display: 'inline-flex', alignItems: 'stretch', borderRadius: 6, overflow: 'hidden', ...style }}
    >
      <button
        type="button"
        style={{ ...btn, borderRadius: '6px 0 0 6px' }}
        onClick={onMainClick}
        disabled={disabled || !prompt.trim()}
        title={preferredAgentId ? `Send to ${preferredAgentLabel ?? 'app agent'}` : 'Send to the latest conversation'}
      >
        {label}
      </button>
      <button
        type="button"
        style={{ ...btn, borderRadius: '0 6px 6px 0', borderLeft: 0, padding: '0 6px' }}
        onClick={() => setPickerOpen(true)}
        disabled={disabled || !prompt.trim()}
        aria-label="Choose a conversation or agent"
        title="Choose a conversation or agent"
      >
        <span aria-hidden="true">⚙</span>
      </button>
      {pickerOpen ? (
        <PromptForwardDialog
          prompt={prompt}
          targets={pickerTargets}
          onClose={() => setPickerOpen(false)}
          onSelect={(target) => {
            setPickerOpen(false);
            forward(target);
          }}
        />
      ) : null}
    </span>
  );
}
