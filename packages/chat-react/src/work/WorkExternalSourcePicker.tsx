/**
 * External source picker (React).
 *
 * Choose an external system / Nexus app (provider + slug) and the binding mode
 * (transparent | ref | mirror). The host supplies the available sources.
 */
export type WorkExternalMode = 'transparent' | 'ref' | 'mirror';

export interface ExternalSourceOption {
  providerId: string;
  slug: string;
  label?: string;
}

export interface WorkExternalSourceValue {
  providerId: string;
  slug: string;
  mode: WorkExternalMode;
}

export interface WorkExternalSourcePickerProps {
  sources: ExternalSourceOption[];
  value?: WorkExternalSourceValue | null;
  onChange?: (value: WorkExternalSourceValue) => void;
  disabled?: boolean;
}

const MODES: ReadonlyArray<{ value: WorkExternalMode; label: string }> = [
  { value: 'transparent', label: 'Transparent (live, no local copy)' },
  { value: 'ref', label: 'Reference (local handle)' },
  { value: 'mirror', label: 'Mirror (synced copy)' },
];

export function WorkExternalSourcePicker({
  sources,
  value,
  onChange,
  disabled,
}: WorkExternalSourcePickerProps) {
  const current = value || (sources[0] ? { ...sources[0], mode: 'transparent' as WorkExternalMode } : null);
  const sourceKey = current ? `${current.providerId}:${current.slug}` : '';

  const emit = (patch: Partial<WorkExternalSourceValue>) => {
    if (!current || !onChange) return;
    onChange({ ...current, ...patch });
  };

  return (
    <div className="nexus-work-external-picker">
      <label className="nexus-work-field">
        <span>External source</span>
        <select
          value={sourceKey}
          disabled={disabled}
          onChange={(e) => {
            const [providerId, slug] = e.target.value.split(':');
            emit({ providerId, slug });
          }}
        >
          {sources.length === 0 ? <option value="">No sources available</option> : null}
          {sources.map((s) => (
            <option key={`${s.providerId}:${s.slug}`} value={`${s.providerId}:${s.slug}`}>
              {s.label || s.slug}
            </option>
          ))}
        </select>
      </label>

      <label className="nexus-work-field">
        <span>Mode</span>
        <select
          value={current?.mode || 'transparent'}
          disabled={disabled}
          onChange={(e) => emit({ mode: e.target.value as WorkExternalMode })}
        >
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
