/**
 * Generic expiring / cancelable share-link helpers for any object (note,
 * project, sub-object). Mirrors the region's file-storage and data-room share
 * semantics: a link is active only when it is not revoked, not expired, and not
 * over its view cap. Pure, so clients and the region agree; no key material
 * flows through here (an encrypted object carries a `keyRef`, never the key).
 */

export type ShareLinkAudience = 'anonymous' | 'authenticated' | 'email';

export interface GenericShareLink {
  shareId: string;
  /** Object kind (e.g. `note`, `project`, `task`). */
  objectKind: string;
  /** Object id. */
  objectId: string;
  ownerOrgId?: string;
  ownerUserId?: string;
  /** Absolute expiry; a share is never open-ended. */
  expiresAt: Date | string;
  /** Optional view cap. */
  maxViews?: number;
  viewCount: number;
  revokedAt?: Date | string | null;
  createdAt: Date | string;
  createdBy: string;
  /** For encrypted objects: the key ref the viewer needs (never the key itself). */
  keyRef?: string;
  /** Who may use the link. */
  audience?: ShareLinkAudience;
  /** Optional email allowlist when `audience === 'email'`. */
  allowedEmails?: string[];
}

/** Default and maximum share-link lifetime (14 days / 90 days). */
export const SHARE_LINK_DEFAULT_TTL_SECONDS = 14 * 24 * 60 * 60;
export const SHARE_LINK_MAX_TTL_SECONDS = 90 * 24 * 60 * 60;
export const SHARE_LINK_MIN_TTL_SECONDS = 60;

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Clamp a requested TTL into [min, max] and return the absolute expiry. */
export function shareLinkExpiryFromTtl(ttlSeconds: number, now = new Date()): Date {
  const clamped = Math.min(
    Math.max(ttlSeconds, SHARE_LINK_MIN_TTL_SECONDS),
    SHARE_LINK_MAX_TTL_SECONDS,
  );
  return new Date(now.getTime() + clamped * 1000);
}

/** Live / non-revoked share: not revoked, not expired, not over `maxViews`. */
export function isShareLinkActive(
  link: Pick<GenericShareLink, 'revokedAt' | 'expiresAt' | 'maxViews' | 'viewCount'>,
  now = new Date(),
): boolean {
  if (link.revokedAt) return false;
  const expiresAt = toDate(link.expiresAt);
  if (!expiresAt || expiresAt.getTime() < now.getTime()) return false;
  if (link.maxViews && (link.viewCount || 0) >= link.maxViews) return false;
  return true;
}

/** Whether a viewer may use the link (audience + email allowlist). */
export function canViewShareLink(
  link: GenericShareLink,
  viewer: { authenticated: boolean; email?: string },
  now = new Date(),
): boolean {
  if (!isShareLinkActive(link, now)) return false;
  switch (link.audience ?? 'anonymous') {
    case 'anonymous':
      return true;
    case 'authenticated':
      return viewer.authenticated;
    case 'email': {
      const email = viewer.email?.trim().toLowerCase();
      if (!email) return false;
      return (link.allowedEmails ?? []).some((entry) => entry.trim().toLowerCase() === email);
    }
  }
}

/** Record a view; throws when the link is not active. Returns the updated link. */
export function recordShareLinkView(link: GenericShareLink, now = new Date()): GenericShareLink {
  if (!isShareLinkActive(link, now)) {
    throw new Error('share link is not active');
  }
  return { ...link, viewCount: (link.viewCount || 0) + 1 };
}

/** Revoke a link (idempotent). */
export function revokeShareLink(link: GenericShareLink, now = new Date()): GenericShareLink {
  return link.revokedAt ? link : { ...link, revokedAt: now };
}
