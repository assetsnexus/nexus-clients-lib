import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PickerModel } from '../models/picker-types.js';
import { intelTone, priceTone } from '../models/intel.js';
import {
  authorMarkInput,
  badgeUsdPerM,
  compactIntelLabel,
  compactPriceLabel,
  displayModelName,
  hostingBadges,
  modelTooltipText,
  pricingTooltipText,
  rowPriceBadges,
  type HostingBadge,
} from '../models/picker-row.js';
import {
  readRecentModelIds,
  rememberModelUsage,
  resolveModelProvider,
} from '../models/providerMark.js';

export type ModelPickerProps = {
  models: PickerModel[];
  value: string | null;
  loading?: boolean;
  disabled?: boolean;
  onChange: (modelId: string | null) => void;
};

export function ModelPicker({ models, value, loading, disabled, onChange }: ModelPickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0, width: 520 });
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    typeof localStorage === 'undefined' ? [] : readRecentModelIds(),
  );

  const byId = useMemo(() => {
    const map = new Map<string, PickerModel>();
    for (const m of models) map.set(m.id, m);
    return map;
  }, [models]);

  const recent = useMemo(() => {
    const out: PickerModel[] = [];
    for (const id of recentIds) {
      const hit = byId.get(id);
      if (hit) out.push(hit);
    }
    return out.slice(0, 5);
  }, [recentIds, byId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => {
      const hay = `${m.id} ${m.label} ${m.externalModelId || ''} ${m.providerId || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [models, query]);

  const selected = (value && byId.get(value)) || null;

  const placeMenu = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    // Wide enough for the longest real model names (fixture: 38 chars after the
    // provider prefix is dropped) plus the IQ / hosting / price columns, capped
    // so the dropdown never overflows the viewport horizontally. The price
    // column holds two In/Out chips, so the floor is wider than a single chip.
    const viewport = Math.max(280, window.innerWidth - 16);
    const desired = Math.max(480, Math.round(box.width + 300));
    const width = Math.min(680, desired, viewport);
    let left = box.right - width;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = box.bottom + 4;
    const maxH = 420;
    if (top + maxH > window.innerHeight - 8) {
      top = Math.max(8, box.top - maxH - 4);
    }
    setMenuPos({ left, top, width });
  }, []);

  useEffect(() => {
    if (!open) return;
    placeMenu();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onPointer(e: MouseEvent) {
      const menu = document.getElementById('nexus-chat-model-menu');
      if (rootRef.current?.contains(e.target as Node) || menu?.contains(e.target as Node)) return;
      setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('resize', placeMenu);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('resize', placeMenu);
    };
  }, [open, placeMenu]);

  function select(id: string | null) {
    if (id) setRecentIds(rememberModelUsage(id));
    onChange(id);
    setOpen(false);
    setQuery('');
  }

  const triggerName = loading
    ? 'Loading…'
    : !models.length
      ? 'No LLM catalog'
      : selected
        ? displayModelName(selected)
        : 'Agent default';
  const triggerProvider = selected ? resolveModelProvider(authorMarkInput(selected)) : null;
  const triggerPriceBadges = selected ? rowPriceBadges(selected) : [];
  const triggerPriceFallback = selected && !triggerPriceBadges.length ? compactPriceLabel(selected) : null;
  const triggerIntel = selected ? compactIntelLabel(selected.intelligenceIndex) : null;
  const triggerTip = selected ? modelTooltipText(selected) : null;
  const triggerPriceTip = selected ? pricingTooltipText(selected) : null;
  const triggerHosting = selected ? hostingBadges(selected.availableHostingTypes, { preferred: selected.preferredHostingType }) : [];

  return (
    <div className="nexus-chat-model-picker" ref={rootRef}>
      <button
        type="button"
        className="nexus-chat-model-picker-trigger"
        disabled={disabled || loading || !models.length}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={triggerTip || undefined}
        aria-label={triggerTip || undefined}
        onClick={() => {
          if (disabled || loading || !models.length) return;
          setOpen((v) => !v);
        }}
      >
        {triggerProvider ? <ProviderIcon provider={triggerProvider} /> : null}
        <span className="nexus-chat-model-picker-trigger-label">{triggerName}</span>
        {triggerPriceBadges.length || triggerPriceFallback || triggerIntel || triggerHosting.length ? (
          <span className="nexus-chat-model-picker-trigger-meta">
            {triggerHosting.length ? <HostingBadges badges={triggerHosting} /> : null}
            {triggerPriceBadges.length || triggerPriceFallback ? (
              <span className="nexus-chat-model-price-col" title={triggerPriceTip || 'Catalog price'}>
                {triggerPriceBadges.map((badge) => (
                  <span key={badge.key} className={`nexus-chat-model-price ${badge.tone}`}>
                    <span className="nexus-chat-model-price-label">{badge.label}</span> {badge.text}
                  </span>
                ))}
                {!triggerPriceBadges.length && triggerPriceFallback ? (
                  <span
                    className={`nexus-chat-model-price ${priceTone(
                      (selected ? badgeUsdPerM(selected) : null) ?? selected?.chatPriceCreditsPerMillion,
                    )}`}
                  >
                    {triggerPriceFallback}
                  </span>
                ) : null}
              </span>
            ) : null}
            {triggerIntel ? (
              <span className={`nexus-chat-model-intel ${intelTone(selected?.intelligenceIndex)}`} title="Intelligence score">
                {triggerIntel}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="nexus-chat-model-picker-caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open ? (
        <div
          id="nexus-chat-model-menu"
          className="nexus-chat-model-picker-menu"
          role="listbox"
          style={{ left: menuPos.left, top: menuPos.top, width: menuPos.width }}
        >
          <div className="nexus-chat-model-picker-toolbar">
            <input
              autoFocus
              type="search"
              placeholder="Filter models…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {recent.length && !query.trim() ? (
            <div className="nexus-chat-model-picker-recent">
              <div className="nexus-chat-model-picker-section-label">Recent</div>
              {recent.map((m) => (
                <ModelPickerRow
                  key={`recent-${m.id}`}
                  model={m}
                  active={m.id === value}
                  onSelect={() => select(m.id)}
                />
              ))}
            </div>
          ) : null}
          <div className="nexus-chat-model-picker-list">
            <button
              type="button"
              role="option"
              aria-selected={!value}
              className={`nexus-chat-model-picker-row${!value ? ' active' : ''}`}
              onClick={() => select(null)}
            >
              <span className="nexus-chat-model-picker-name">
                <strong>Agent default</strong>
              </span>
            </button>
            {filtered.map((m) => (
              <ModelPickerRow key={m.id} model={m} active={m.id === value} onSelect={() => select(m.id)} />
            ))}
            {!filtered.length ? <p className="nexus-chat-model-picker-empty">No matches</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProviderIcon({
  provider,
}: {
  provider: ReturnType<typeof resolveModelProvider>;
}) {
  const [broken, setBroken] = useState(false);
  const tip = provider.prefix ? `${provider.label} (${provider.prefix})` : provider.label;
  if (provider.iconUrl && !broken) {
    return (
      <img
        className="nexus-chat-model-provider-icon"
        src={provider.iconUrl}
        alt=""
        title={tip}
        width={16}
        height={16}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  const letter = (provider.prefix || '?').slice(0, 1).toUpperCase();
  return (
    <span
      className="nexus-chat-model-provider-badge"
      title={tip}
      style={{ background: provider.color }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}

function HostingBadges({ badges }: { badges: HostingBadge[] }) {
  if (!badges.length) return null;
  return (
    <span className="nexus-chat-model-hosting" role="group" aria-label="Available hosting types">
      {badges.map((b) => (
        <span
          key={b.key}
          className={`nexus-chat-model-hosting-pill hosting-${b.key.replace(/_cloud$|_processing$/, '')}${
            b.preferred ? ' is-preferred' : ''
          }`}
          title={b.label}
          aria-label={b.label}
        >
          {b.icon ? <span className="nexus-chat-model-hosting-icon" aria-hidden="true">{b.icon}</span> : null}
          {b.short}
        </span>
      ))}
    </span>
  );
}

/**
 * One dropdown row: name + provider, hosting, intelligence, and price.
 * Data-policy chips live in the model-details sheet only.
 */
export function ModelPickerRow({
  model,
  active,
  onSelect,
}: {
  model: PickerModel;
  active: boolean;
  onSelect: () => void;
}) {
  const provider = resolveModelProvider(authorMarkInput(model));
  const name = displayModelName(model);
  const tooltip = modelTooltipText(model);
  const priceBadges = rowPriceBadges(model);
  const priceFallback = !priceBadges.length ? compactPriceLabel(model) : null;
  const intel = compactIntelLabel(model.intelligenceIndex);
  const priceTip = pricingTooltipText(model);
  const badges = hostingBadges(model.availableHostingTypes, {
    preferred: model.preferredHostingType,
  });
  // Data-policy chips (no-log / no-mod / …) live in the model-details sheet only —
  // keeping them off the row leaves a clean hosting + IQ column pair.
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      className={`nexus-chat-model-picker-row${active ? ' active' : ''}`}
      title={tooltip || undefined}
      aria-label={tooltip || undefined}
      onClick={onSelect}
    >
      <span className="nexus-chat-model-picker-name">
        <ProviderIcon provider={provider} />
        <strong>{name}</strong>
      </span>
      <span className="nexus-chat-model-col nexus-chat-model-col-hosting">
        <HostingBadges badges={badges} />
      </span>
      <span className="nexus-chat-model-col nexus-chat-model-col-intel">
        {intel ? (
          <span
            className={`nexus-chat-model-intel ${intelTone(model.intelligenceIndex)}`}
            title="Intelligence score"
          >
            {intel}
          </span>
        ) : (
          <span className="nexus-chat-model-col-empty" title="No intelligence score">
            —
          </span>
        )}
      </span>
      <span className="nexus-chat-model-col nexus-chat-model-col-price" title={priceTip || 'Catalog price'}>
        {priceBadges.map((badge) => (
          <span key={badge.key} className={`nexus-chat-model-price ${badge.tone}`}>
            <span className="nexus-chat-model-price-label">{badge.label}</span> {badge.text}
          </span>
        ))}
        {!priceBadges.length && priceFallback ? (
          <span
            className={`nexus-chat-model-price ${priceTone(badgeUsdPerM(model) ?? model.chatPriceCreditsPerMillion)}`}
          >
            {priceFallback}
          </span>
        ) : null}
      </span>
    </button>
  );
}
