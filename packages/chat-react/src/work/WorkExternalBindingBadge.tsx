/**
 * External binding badge (React).
 *
 * Shows which external system / Nexus app a task or project is bound to and in
 * which mode (transparent | ref | mirror), with a link when one is known.
 */
export interface WorkExternalBindingLike {
  externalSource?: { providerId?: string; slug?: string } | null;
  mode?: 'transparent' | 'ref' | 'mirror';
  externalUrl?: string | null;
}

export interface WorkExternalBindingBadgeProps {
  binding: WorkExternalBindingLike | null | undefined;
}

export function WorkExternalBindingBadge({ binding }: WorkExternalBindingBadgeProps) {
  if (!binding?.externalSource?.slug) return null;
  const source = binding.externalSource.slug;
  const mode = binding.mode || 'transparent';
  return (
    <span className="nexus-work-external-badge" title={`${source} · ${mode}`}>
      <span className="nexus-work-external-badge__source">{source}</span>
      <span className={`nexus-work-external-badge__mode nexus-work-external-badge__mode--${mode}`}>{mode}</span>
      {binding.externalUrl ? (
        <a
          className="nexus-work-external-badge__link"
          href={binding.externalUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          Open
        </a>
      ) : null}
    </span>
  );
}
