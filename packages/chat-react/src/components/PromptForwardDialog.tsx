import type { CSSProperties } from 'react';

/** One selectable destination in the prompt-forward picker. */
export type PromptForwardTarget = {
  /** Contact / agent id (thread target). Empty for the "latest conversation" row. */
  id?: string;
  label: string;
  kind: 'latest' | 'conversation' | 'agent';
  subtitle?: string;
  avatarUrl?: string;
};

export const LATEST_TARGET: PromptForwardTarget = {
  kind: 'latest',
  label: 'Latest conversation',
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/**
 * Quick "send this prompt to chat" picker. Lists the current/latest conversation
 * plus whatever recent conversations / agents the host passes in, so a canvas or
 * a Nexus OAuth app can route a prompt without embedding the chat UI.
 */
export function PromptForwardDialog({
  prompt,
  targets,
  onSelect,
  onClose,
}: {
  prompt: string;
  targets: PromptForwardTarget[];
  onSelect: (target: PromptForwardTarget) => void;
  onClose: () => void;
}) {
  const rows: PromptForwardTarget[] = [LATEST_TARGET, ...targets];
  const bg = 'var(--nx-surface, #12181e)';
  const border = 'var(--nx-border-soft, #2a3642)';
  const text = 'var(--nx-text, #e8eef6)';
  const muted = 'var(--nx-text-muted, #93a1b0)';
  const rowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '8px 10px',
    border: 0,
    borderBottom: `1px solid ${border}`,
    background: 'transparent',
    color: text,
    font: 'inherit',
    fontSize: 12,
    textAlign: 'left',
    cursor: 'pointer',
  };
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 70,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.45)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Send prompt to chat"
    >
      <div style={{ width: 380, maxWidth: '94vw', maxHeight: '80vh', display: 'flex', flexDirection: 'column', background: bg, color: text, border: `1px solid ${border}`, borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '10px 12px', borderBottom: `1px solid ${border}` }}>
          <strong style={{ fontSize: 13 }}>Send prompt to chat</strong>
          <span style={{ flex: 1 }} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'transparent', border: 0, color: muted, cursor: 'pointer', fontSize: 14 }}
          >
            ✕
          </button>
        </div>
        <p style={{ margin: 0, padding: '8px 12px', fontSize: 11, color: muted, borderBottom: `1px solid ${border}`, maxHeight: 64, overflow: 'hidden' }}>
          {prompt.length > 160 ? `${prompt.slice(0, 157)}…` : prompt}
        </p>
        <div style={{ overflow: 'auto' }}>
          {rows.map((target, index) => (
            <button
              key={`${target.kind}:${target.id ?? index}`}
              type="button"
              style={rowStyle}
              onClick={() => onSelect(target)}
            >
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--nx-surface-alt, #1a232c)',
                  color: muted,
                  fontSize: 10,
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {target.avatarUrl ? (
                  <img src={target.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : target.kind === 'latest' ? (
                  '↩'
                ) : (
                  initials(target.label)
                )}
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{target.label}</span>
                {target.subtitle ? (
                  <span style={{ fontSize: 10, color: muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {target.subtitle}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
        <p style={{ margin: 0, padding: '8px 12px', fontSize: 10, color: muted }}>
          The prompt is inserted into the composer; nothing is sent automatically.
        </p>
      </div>
    </div>
  );
}
