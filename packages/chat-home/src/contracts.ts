/**
 * Framework-free contracts for the Nexus chat home dashboard.
 *
 * A widget is a pure async loader over an injected command client + cache. The
 * React / Vue / React Native renderers only translate `HomeWidgetResult` into
 * markup, so the business logic (payloads, parsing, permission gaps, caching)
 * lives in one place and cannot drift between clients.
 */

/** Minimal command surface a host must provide (chat-core's `CommandClient`). */
export type HomeCommandClient = {
  send(
    command: string,
    payload?: Record<string, unknown>,
    opts?: { requestId?: string },
  ): Promise<unknown>;
};

/** Subset of `ChatCacheStore` the dashboard uses. */
export type HomeCache = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs?: number): Promise<void>;
};

export type HomeIdentity = {
  /**
   * Opaque, stable cache key for the active identity (user + org/membership).
   * Widgets never inspect it; it only partitions cached payloads.
   */
  key: string;
  userId?: string;
  orgId?: string;
  membershipId?: string;
  locale?: string;
};

/** One identity the client manages (private context or an org membership). */
export type HomeIdentityRef = {
  key: string;
  label: string;
  userId?: string;
  orgId?: string;
  role?: string;
  kind: 'private' | 'org';
  /** Already-resolved org logo (org identities) or owner avatar (private). */
  avatarUrl?: string;
};

/**
 * Host-provided local data for a widget — the app's **own** rows, as opposed to
 * the Nexus rail. The SDK runs it alongside the widget's Nexus loader and
 * merges the two. When the Nexus rail is denied but the local rail answers, the
 * widget still renders the local rows (`partial: true` + a `providerGaps`
 * entry), so an app's own notifications/tasks/notes are never hidden by a
 * missing Nexus grant. Return `null` when the host has no local source for the
 * widget.
 */
export type HomeLocalLoader = (
  widgetId: string,
  opts?: { variant?: string },
) => Promise<HomeWidgetLoadResult | null> | HomeWidgetLoadResult | null;

export type HomeWidgetContext = {
  command: HomeCommandClient;
  /**
   * The app's own data for a widget (dual rail). Optional: a host with no local
   * store leaves it unset and the widget is Nexus-only.
   */
  local?: HomeLocalLoader;
  cache: HomeCache;
  identity: HomeIdentity;
  /**
   * Every identity the client manages (private + each org membership).
   * Org-scoped applets fan out over the `org` entries; a personal-only client
   * leaves this empty and falls back to `identity`.
   */
  identities?: HomeIdentityRef[];
  /**
   * Send a command as one of `identities` (the host updates its auth rail
   * before the call). Falls back to `command.send` when absent.
   */
  sendAs?: (
    identityKey: string,
    command: string,
    payload?: Record<string, unknown>,
  ) => Promise<unknown>;
  /**
   * Region/gateway base URL used to absolutize `/public-files/...` assets. An
   * app origin would turn a relative path into an HTML history fallback, which
   * is why a logo renders as a broken-image placeholder without it.
   */
  publicFilesBaseUrl?: string;
  /** Portal origin, for app assets that live on the portal (`/static/...`). */
  portalBaseUrl?: string;
  /**
   * This client's own Nexus OAuth client id. The Apps applet marks the matching
   * entry as `isSelf`, so the renderer can hide "Open" for the app it is
   * already inside.
   */
  selfClientId?: string;
  /** Chat/shell translator. Widgets pass stable keys (see `HOME_I18N`). */
  t?: (key: string, vars?: Record<string, unknown>) => string;
  /** Resume or start a conversation with an agent (used by the Apps widget). */
  openConversation?: (agentId: string) => void | Promise<void>;
  /** Open an external URL or deep link. */
  openUrl?: (url: string) => void;
  now?: () => number;
  /** Cooperative cancellation, checked between async steps. */
  signal?: { aborted?: boolean };
};

/**
 * Why a block cannot show data. Renderers turn `install_app` into a market
 * install CTA and `grant` into the existing elevation/grant prompt — no new
 * permission rail is introduced by the dashboard.
 */
export type HomePermissionGap =
  | {
      kind: 'install_app';
      clientId: string;
      appName?: string;
      message: string;
    }
  | {
      kind: 'grant';
      message: string;
      command?: string;
      /** Raw `permissionElevation` payload from chat-core's `SendResult`. */
      elevation?: unknown;
    }
  | {
      kind: 'org_access';
      message: string;
      orgId?: string;
    }
  | {
      kind: 'other';
      message: string;
      details?: unknown;
    };

export type HomeWidgetStatus = 'ok' | 'empty' | 'permission' | 'error';

export type HomeWidgetStat = {
  id: string;
  labelKey: string;
  value: number;
  tone?: 'muted' | 'warning' | 'danger';
};

export type HomeWidgetResult<D = unknown> = {
  status: HomeWidgetStatus;
  data?: D;
  gap?: HomePermissionGap;
  error?: { code?: string; message: string };
  /** Small counts shown next to the applet footer (unread, important, …). */
  stats?: HomeWidgetStat[];
  /**
   * Total rows the source holds (not just the page). Lets a renderer offer a
   * "Show all" footer without a second query.
   */
  total?: number;
  /**
   * `true` when at least one source answered while another was unavailable
   * (aggregated object widgets). Renderers show a "some sources unavailable"
   * hint instead of pretending the list is complete.
   */
  partial?: boolean;
  /** Per-provider gaps for aggregated widgets. */
  providerGaps?: Array<{ provider: string; gap: HomePermissionGap }>;
  /** Epoch ms when the loader produced this result. */
  fetchedAt: number;
};

/** What a loader returns; `runHomeWidget` stamps `fetchedAt`. */
export type HomeWidgetLoadResult<D = unknown> = Omit<HomeWidgetResult<D>, 'fetchedAt'>;

export type HomeWidgetVariant = {
  id: string;
  titleKey: string;
};

/** A per-row action a widget exposes (e.g. "Mark read"). */
export type HomeWidgetItemAction = {
  id: string;
  titleKey: string;
  perform(ctx: HomeWidgetContext, item: unknown): Promise<void>;
};

/** Where a home file row lives. */
export type HomeFileSource = 'storage' | 'workspace' | 'data_room';

/** File metadata a renderer can hand to its file viewer or open action. */
export type HomeFileRef = {
  id: string;
  name: string;
  mimeType?: string;
  url?: string;
  downloadUrl?: string;
  openPath?: string;
  /** Storage bucket/workspace id when the row lives in a bucket. */
  workspaceId?: string;
  /** Folder id for a mini-app canvas folder row (the row id is the folder id). */
  folderId?: string;
  /** Where the row lives, so an opener can pick the portal surface. */
  source?: HomeFileSource;
  sourceId?: string;
  sourceName?: string;
  /** `canvas` rows open in a canvas viewer; every other row is a file. */
  kind?: 'canvas' | 'file';
  /** Identity that owns the row (private context or an org membership). */
  identityKey?: string;
  identityLabel?: string;
  identityKind?: 'private' | 'org';
};

/**
 * A quick-review popup for an applet row (pending approval, contact/DM request).
 * The renderer shows the details and sends the approve/deny command as the
 * row's own identity.
 */
export type HomeWidgetReview = {
  title: string;
  summary?: string;
  details?: Array<{ label: string; value: string }>;
  approve?: { command: string; payload?: Record<string, unknown> };
  deny?: {
    command: string;
    payload?: Record<string, unknown>;
    /** Payload key the denial comment is written to (default `comment`). */
    commentField?: string;
  };
  identityKey?: string;
};

export type HomeWidgetDefinition<D = unknown> = {
  /** Stable id used in layout config and cache keys. */
  id: string;
  /** i18n key for the block title. */
  titleKey: string;
  /** Default position; lower first. */
  order?: number;
  /** Hide unless explicitly enabled by the host. Defaults to `true`. */
  defaultVisible?: boolean;
  /** Optional tabs within one block (e.g. tasks | notes | crm). */
  variants?: HomeWidgetVariant[];
  /** Default variant id when `variants` is set. */
  defaultVariant?: string;
  /** Push/event names that should invalidate the cached payload. */
  refreshOn?: string[];
  /** Per-row actions the renderer should offer (mark read, complete, …). */
  itemActions?: (item: unknown) => HomeWidgetItemAction[];
  load(
    ctx: HomeWidgetContext,
    opts?: { variant?: string },
  ): Promise<HomeWidgetLoadResult<D>>;
};

export type HomeLayoutConfig = {
  /** Explicit ordered widget ids (usually the user's saved order). */
  widgets?: string[];
  /** Widget ids the user turned off. */
  hidden?: string[];
  /** Per-widget order override; lower first. */
  order?: Record<string, number>;
};

/** Snapshot returned to a renderer: paint `cached` first, then swap in `fresh`. */
export type HomeWidgetSnapshot<D = unknown> = {
  cached: HomeWidgetResult<D> | null;
  fresh: HomeWidgetResult<D>;
  cacheKey: string;
};

/* ------------------------------------------------------------------ */
/*  Applet (public name for a home widget)                             */
/* ------------------------------------------------------------------ */

/** A home **applet**: one card on the dashboard (notifications, apps, work…). */
export type HomeAppletDefinition<D = unknown> = HomeWidgetDefinition<D>;
export type HomeAppletContext = HomeWidgetContext;
export type HomeAppletResult<D = unknown> = HomeWidgetResult<D>;
export type HomeAppletLoadResult<D = unknown> = HomeWidgetLoadResult<D>;
export type HomeAppletItemAction = HomeWidgetItemAction;
export type HomeAppletLayoutConfig = HomeLayoutConfig;
export type HomeAppletVariant = HomeWidgetVariant;
export type HomeAppletSnapshot<D = unknown> = HomeWidgetSnapshot<D>;
export type HomeAppletStat = HomeWidgetStat;
