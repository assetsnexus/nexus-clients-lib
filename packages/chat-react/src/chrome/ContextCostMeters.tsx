import { useState } from 'react';
import type { NexusChat, PanelState } from '@nexus/chat-core';
import { usageBarModel } from '@nexus/chat-core';
import { contextDonutModel } from './context-donut.js';
import { ContextDonut } from './ContextDonut.js';
import { UsageBars } from './UsageBars.js';
import { formatMinor } from '../components/SpendChip.js';

/** Context + cache-hit dual bar (opens the usage pie), for the column header. */
export function ContextCostMeters({
  panel,
  chat,
  conversationId,
  voiceCostMinor = null,
  voiceCostCurrency = null,
}: {
  panel: PanelState | null;
  /** TTS/STT spend for the open conversation (host voice ledger), merged into the cost. */
  voiceCostMinor?: number | null;
  voiceCostCurrency?: string | null;
  /** Chat controller, so the dialog can compact the conversation (portal parity). */
  chat?: NexusChat | null;
  /**
   * The app's resolved active conversation. Preferred over `panel.conversationId`
   * because the panel object can lag behind `state.conversationId` right after a
   * thread opens, which would otherwise hide the Compact button.
   */
  conversationId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [compactError, setCompactError] = useState<string | null>(null);
  const usage = panel?.usage;
  const convId = conversationId ?? panel?.conversationId ?? null;
  const canCompact = Boolean(convId && !panel?.roomId && chat?.compactConversation);
  const model = contextDonutModel({
    snapshot: usage?.contextSnapshot,
    tokensUsed: usage?.tokensUsed,
    maxContextTokens: usage?.maxContextTokens,
  });
  const bars = usageBarModel(usage);
  // Conversation cost (LLM + speech) in the column header. The inference sends
  // `displayCostMinor`/`costCents`; `creditsChargedCents` is the prepaid-credit
  // fallback. Without this the column layout never showed the cost at all.
  const costMinor =
    (usage?.displayCostMinor ?? usage?.costCents ?? usage?.creditsChargedCents ?? 0) +
    (voiceCostMinor ?? 0);
  const costLabel =
    costMinor > 0 ? formatMinor(costMinor, usage?.displayCurrency ?? voiceCostCurrency ?? null) : null;

  const compact = () => {
    if (!convId || !chat) return;
    setCompacting(true);
    setCompactError(null);
    void chat
      .compactConversation({ conversationId: convId })
      .catch((e) => setCompactError(e instanceof Error ? e.message : 'Compact failed'))
      .finally(() => setCompacting(false));
  };

  return (
    <div className="nexus-chat__column-meters">
      <button
        type="button"
        className="nexus-chat__meter"
        data-nexus-context=""
        aria-label={`Context ${model.pct == null ? '—' : `${model.pct}%`}`}
        title="Context usage and prompt-cache hit rate"
        onClick={() => setOpen(true)}
      >
        <UsageBars usage={usage} compact />
      </button>
      {costLabel ? (
        <span className="nexus-chat__meter nexus-chat__meter--cost" title="Conversation cost (LLM + speech)">
          {costLabel}
        </span>
      ) : null}
      {open ? (
        <div className="nexus-chat__sheet-backdrop" onClick={() => setOpen(false)} role="presentation">
          <div
            className="nexus-chat__sheet nexus-chat__context-panel"
            role="dialog"
            aria-label="Context"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nexus-chat__sheet-header">
              <strong>Context</strong>
              <button type="button" className="nexus-chat__btn" onClick={() => setOpen(false)}>
                ×
              </button>
            </div>
            <ContextDonut model={model} />
            {model.slices.length ? (
              <ul className="nexus-chat__donut-legend">
                {model.slices.map((slice) => (
                  <li key={slice.category}>
                    <span>
                      <span className="nexus-chat__donut-dot" style={{ background: slice.color }} />
                      {slice.label}
                    </span>
                    <span>{slice.pct}%</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nexus-chat__muted">{model.tokenLabel}</p>
            )}
            {bars.hasAny ? (
              <div className="nexus-chat__context-bars" data-nexus-usage="">
                <UsageBars usage={usage} />
              </div>
            ) : null}
            {canCompact ? (
              <div className="nexus-chat__sheet-actions">
                <button
                  type="button"
                  className="nexus-chat__btn nexus-chat__btn--primary"
                  disabled={compacting}
                  onClick={compact}
                >
                  {compacting ? 'Compacting…' : 'Compact'}
                </button>
              </div>
            ) : null}
            {compactError ? <p className="nexus-chat__error">{compactError}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
