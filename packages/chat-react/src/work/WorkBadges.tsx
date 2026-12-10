/**
 * Shared work badges (React).
 *
 * Presentational: they take a row's provenance / editor ref / share and render
 * the label from `@nexus/work-core`. No network calls, so they work in the
 * portal, the Nexus app and the desktop app.
 */
import {
  editorRefBadge,
  federationBadge,
  provenanceBadge,
  type EditorRefLike,
  type ProvenanceLike,
  type ShareLike,
  type WorkVisibility,
} from '@nexus/work-core';

export function ProvenanceBadge({ provenance }: { provenance: ProvenanceLike | null | undefined }) {
  const badge = provenanceBadge(provenance);
  if (!badge) return null;
  return (
    <span className={`nexus-work-badge nexus-work-badge--${badge.tone}`} title={badge.label}>
      {badge.label}
    </span>
  );
}

export function EditorRefBadge({ editorRef }: { editorRef: EditorRefLike | null | undefined }) {
  const badge = editorRefBadge(editorRef);
  return (
    <span className={`nexus-work-badge nexus-work-badge--${badge.tone}`} title={badge.label}>
      {badge.label}
    </span>
  );
}

export function FederationBadge({ share }: { share: ShareLike | null | undefined }) {
  const label = federationBadge(share);
  if (!label) return null;
  return (
    <span className="nexus-work-badge nexus-work-badge--federated" title={label}>
      {label}
    </span>
  );
}

export const VISIBILITY_OPTIONS: ReadonlyArray<{ value: WorkVisibility; label: string }> = [
  { value: 'org_internal', label: 'Org members' },
  { value: 'self', label: 'Only me' },
  { value: 'shared_orgs', label: 'Org + shared orgs' },
  { value: 'public', label: 'Public' },
];

export interface VisibilityPickerProps {
  value?: WorkVisibility | null;
  onChange?: (value: WorkVisibility) => void;
  disabled?: boolean;
  id?: string;
}

export function VisibilityPicker({ value, onChange, disabled, id }: VisibilityPickerProps) {
  return (
    <select
      id={id}
      className="nexus-work-visibility"
      value={value || 'org_internal'}
      disabled={disabled}
      onChange={(e) => onChange?.(e.target.value as WorkVisibility)}
    >
      {VISIBILITY_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
