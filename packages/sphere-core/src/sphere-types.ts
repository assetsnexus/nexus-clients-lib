/**
 * Canonical Sphere vocabulary (mirrors the region contract).
 *
 * A Sphere is an organization with `orgKind: 'virtual'`. Its `kind` and
 * lifecycle `status` are closed sets; keep them here so the wizard and any app
 * built on it cannot drift when a new kind or status is added.
 */

export const SPHERE_KINDS = ['initiative', 'community', 'partnership', 'custom'] as const;
export type SphereKind = (typeof SPHERE_KINDS)[number];

export const SPHERE_STATUSES = ['active', 'archived', 'promoted'] as const;
export type SphereStatus = (typeof SPHERE_STATUSES)[number];

/** True when a Sphere must not appear in a picker or a default list. */
export function isHiddenSphereStatus(status: SphereStatus | string | null | undefined): boolean {
  return status === 'archived' || status === 'promoted';
}
