/**
 * Second image on a conversation: who the agent belongs to.
 * The same rule is used by the React list, the React header, and both Vue panels.
 */
export type OwnerAttribution = {
  kind: 'user' | 'org' | 'none';
  label: string | null;
  avatarUrl: string | null;
};

export function parseOwnerAttribution(value: unknown): OwnerAttribution | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as { kind?: unknown; label?: unknown; avatarUrl?: unknown };
  const kind = row.kind === 'user' || row.kind === 'org' || row.kind === 'none' ? row.kind : null;
  if (!kind) return null;
  const avatarUrl = typeof row.avatarUrl === 'string' ? row.avatarUrl.trim() : '';
  const label = typeof row.label === 'string' ? row.label.trim() : '';
  return { kind, label: label || null, avatarUrl: avatarUrl || null };
}

/**
 * List mark. When the server sent attribution, the listing identity's logo is
 * not used. Older payloads still use that logo when `showListingIdentity` is set.
 */
export function ownerMarkUrl(input: {
  ownerAttribution?: OwnerAttribution | null;
  listingIdentityLogo?: string | null;
  showListingIdentity?: boolean;
}): string | null {
  const attribution = input.ownerAttribution;
  if (attribution) {
    return attribution.kind === 'none' ? null : attribution.avatarUrl;
  }
  if (!input.showListingIdentity) return null;
  const logo = typeof input.listingIdentityLogo === 'string' ? input.listingIdentityLogo.trim() : '';
  return logo || null;
}

/**
 * Open-chat header. A global agent and a hidden private picture show nothing.
 * An organisation with no stored logo may use the host's known logo.
 * Without attribution, the host fallback is shown.
 */
export function resolveOwnerAvatarUrl(input: {
  ownerAttribution?: unknown;
  fallbackUrl?: string | null;
}): string | null {
  const attribution = parseOwnerAttribution(input.ownerAttribution);
  const fallback = typeof input.fallbackUrl === 'string' ? input.fallbackUrl.trim() : '';
  if (!attribution) return fallback || null;
  if (attribution.kind === 'none' || attribution.kind === 'user') return attribution.avatarUrl;
  return attribution.avatarUrl || fallback || null;
}
