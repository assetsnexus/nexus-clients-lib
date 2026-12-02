/**
 * Generic notification avatar hydration for the React clients.
 *
 * Mirrors the portal's `notification-source-avatars`: inbox rows carry a
 * `source` id only (no image bytes), and the client resolves the same avatar a
 * chat row would — asset → blueprint thumbnail, AI employee → profile picture,
 * org → logo, app → OAuth branding, system → region branding.
 *
 * Loaders are injected so the SDK stays headless (no region/portal imports).
 */

export type NotificationSourceLike = {
  kind?: string;
  oauthClientId?: string;
  assetId?: string;
  blueprintId?: string;
  virtualEmployeeId?: string;
  orgId?: string;
  userId?: string;
};

export type NotificationAvatarLoaders = {
  getAssetInstance?: (assetId: string) => Promise<{ blueprintId?: string; name?: string } | null>;
  getBlueprintMedia?: (blueprintId: string, slot?: string) => Promise<{ src?: string } | null>;
  getVirtualEmployeeMedia?: (id: string, slot?: string) => Promise<{ src?: string } | null>;
  /** Resolve the agent's display name (the media loader only returns an image). */
  getVirtualEmployee?: (id: string) => Promise<{ name?: string } | null>;
  getAppBranding?: (clientId: string) => Promise<{ logo?: string; name?: string } | null>;
  getOrgBranding?: (orgId: string) => Promise<{ logo?: string; name?: string } | null>;
  getRegionBranding?: () => Promise<{ logo?: string; name?: string } | null>;
};

export type AvatarHydratable = {
  source?: NotificationSourceLike | null;
  avatarUrl?: string;
  sourceLabel?: string;
  sourceKind?: string;
  data?: Record<string, unknown> | null;
};

const FALLBACK_LABEL: Record<string, string> = {
  app: 'App',
  asset: 'Asset',
  ai_employee: 'AI agent',
  org: 'Organization',
  system: 'Nexus',
  user: 'User',
};

export function inferNotificationSource(row: AvatarHydratable): NotificationSourceLike {
  const source = row?.source;
  const data = (row?.data || {}) as Record<string, unknown>;
  const dataAssetId = typeof data.assetInstanceId === 'string' ? data.assetInstanceId : data.assetId;
  const assetId = typeof dataAssetId === 'string' && dataAssetId.trim() ? dataAssetId.trim() : '';
  if (source && typeof source === 'object' && source.kind) {
    // Some clients normalise `source` down to `{ kind }` only; recover the id
    // from `data` so the asset avatar still resolves.
    if (source.kind === 'asset' && !source.assetId && !source.blueprintId && assetId) {
      return { ...source, assetId };
    }
    return source;
  }
  if (assetId) return { kind: 'asset', assetId };
  return { kind: 'system' };
}

function srcOf(media: { src?: string } | string | null | undefined): string {
  if (!media) return '';
  if (typeof media === 'string') return media;
  return typeof media.src === 'string' ? media.src : '';
}

async function resolveAsset(
  source: NotificationSourceLike,
  loaders: NotificationAvatarLoaders,
): Promise<{ url: string; label: string }> {
  let blueprintId = source.blueprintId;
  let name: string | undefined;
  if (source.assetId && loaders.getAssetInstance) {
    const instance = await loaders.getAssetInstance(source.assetId).catch(() => null);
    if (!blueprintId) blueprintId = instance?.blueprintId;
    name = instance?.name?.trim() || undefined;
  }
  const label = name || FALLBACK_LABEL.asset;
  if (!blueprintId || !loaders.getBlueprintMedia) return { url: '', label };
  const media = await loaders.getBlueprintMedia(blueprintId, 'thumbnail').catch(() => null);
  return { url: srcOf(media), label };
}

async function resolveOne(
  source: NotificationSourceLike,
  loaders: NotificationAvatarLoaders,
): Promise<{ url: string; label: string }> {
  switch (source.kind) {
    case 'asset':
      return resolveAsset(source, loaders);
    case 'ai_employee': {
      const name = source.virtualEmployeeId && loaders.getVirtualEmployee
        ? (await loaders.getVirtualEmployee(source.virtualEmployeeId).catch(() => null))?.name?.trim()
        : undefined;
      const label = name || FALLBACK_LABEL.ai_employee;
      if (!source.virtualEmployeeId || !loaders.getVirtualEmployeeMedia) {
        return { url: '', label };
      }
      const media = await loaders
        .getVirtualEmployeeMedia(source.virtualEmployeeId, 'profilePicture')
        .catch(() => null);
      return { url: srcOf(media), label };
    }
    case 'app': {
      if (!source.oauthClientId || !loaders.getAppBranding) {
        return { url: '', label: FALLBACK_LABEL.app };
      }
      const branding = await loaders.getAppBranding(source.oauthClientId).catch(() => null);
      return { url: branding?.logo || '', label: branding?.name || FALLBACK_LABEL.app };
    }
    case 'org': {
      if (!source.orgId || !loaders.getOrgBranding) {
        return { url: '', label: FALLBACK_LABEL.org };
      }
      const branding = await loaders.getOrgBranding(source.orgId).catch(() => null);
      return { url: branding?.logo || '', label: branding?.name || FALLBACK_LABEL.org };
    }
    case 'system': {
      if (!loaders.getRegionBranding) return { url: '', label: FALLBACK_LABEL.system };
      const branding = await loaders.getRegionBranding().catch(() => null);
      return { url: branding?.logo || '', label: branding?.name || FALLBACK_LABEL.system };
    }
    default:
      return { url: '', label: source.kind || 'Notification' };
  }
}

/**
 * Attach client-only `avatarUrl` / `sourceLabel` / `sourceKind` to each row.
 * Never mutates the input; resolved URLs are cached per source for the call.
 *
 * Unique sources are resolved with a small concurrency pool so a page of rows
 * does not serialize dozens of network lookups.
 */
export async function hydrateNotificationAvatars<T extends AvatarHydratable>(
  rows: readonly T[],
  loaders: NotificationAvatarLoaders,
  options: { concurrency?: number } = {},
): Promise<Array<T & { avatarUrl: string; sourceLabel: string; sourceKind: string }>> {
  const items = Array.isArray(rows) ? rows : [];
  const cache = new Map<string, { url: string; label: string }>();
  const keyOf = (source: NotificationSourceLike): string => {
    switch (source.kind) {
      case 'asset':
        return `asset:${source.blueprintId || source.assetId || ''}`;
      case 'ai_employee':
        return `ve:${source.virtualEmployeeId || ''}`;
      case 'app':
        return `app:${source.oauthClientId || ''}`;
      case 'org':
        return `org:${source.orgId || ''}`;
      case 'user':
        return `user:${source.userId || ''}`;
      default:
        return 'system';
    }
  };
  const pending = new Map<string, NotificationSourceLike>();
  for (const row of items) {
    const source = inferNotificationSource(row);
    const key = keyOf(source);
    if (!cache.has(key) && !pending.has(key)) pending.set(key, source);
  }
  const entries = [...pending.entries()];
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, entries.length || 1));
  let cursor = 0;
  const worker = async () => {
    while (cursor < entries.length) {
      const [key, source] = entries[cursor];
      cursor += 1;
      try {
        cache.set(key, await resolveOne(source, loaders));
      } catch {
        cache.set(key, { url: '', label: '' });
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return items.map((row) => {
    const source = inferNotificationSource(row);
    const hit = cache.get(keyOf(source));
    return {
      ...row,
      source,
      sourceKind: source.kind || 'system',
      avatarUrl: hit?.url || row.avatarUrl || '',
      sourceLabel: hit?.label || row.sourceLabel || '',
    };
  });
}
