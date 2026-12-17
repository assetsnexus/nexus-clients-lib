import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CommandClient, NexusChat } from '@nexus/chat-core';
import {
  homeCacheKey,
  readCachedHomeWidget,
  registerHomeWidgets,
  registerNativeHomeWidgets,
  resolveHomeLayout,
  runHomeWidget,
  writeCachedHomeWidget,
  type HomeCache,
  type HomeFileRef,
  type HomeIdentity,
  type HomeIdentityRef,
  type HomeLayoutConfig,
  type HomeLocalLoader,
  type HomePermissionGap,
  type HomeWidgetContext,
  type HomeWidgetDefinition,
  type HomeWidgetItemAction,
  type HomeWidgetResult,
  type HomeWidgetReview,
  type HomeWidgetVariant,
  type HomeFileOpenEventSink,
  type HomeFileOpenMode,
  openHomeFile,
  resolveHomeObjectView,
  sendAsIdentityKey,
} from '@nexus/chat-home';
import { openContactThread } from '../utils/openContactFlow.js';
import { AppletErrorBoundary } from './AppletErrorBoundary.js';

const DEFAULT_LABELS: Record<string, string> = {
  'home.title': 'Home',
  'home.refresh': 'Refresh',
  'home.retry': 'Retry',
  'home.loading': 'Loading…',
  'home.empty': 'Nothing here yet.',
  'home.showAll': 'Show all',
  'home.install': 'Install app',
  'home.grant': 'Grant access',
  'home.notifications.title': 'Notifications',
  'home.notifications.markRead': 'Mark read',
  'home.notifications.unread': 'unread',
  'home.notifications.important': 'important',
  'home.notifications.on': 'On',
  'home.notifications.off': 'Off',
  'home.notifications.configure': 'Notification settings',
  'home.recentMessages.title': 'Recent messages',
  'home.recentMessages.unread': 'Unread',
  'home.recentMessages.pending': 'Needs review',
  'home.recentMessages.unreadCount': 'unread',
  'home.recentMessages.requestCount': 'requests',
  'home.recentMessages.pendingCount': 'pending',
  'home.recentMessages.outreachCount': 'outreach',
  'home.review.open': 'Review',
  'home.review.approve': 'Approve',
  'home.review.deny': 'Deny',
  'home.review.cancel': 'Cancel',
  'home.review.comment': 'Comment for the agent (optional)',
  'home.review.failed': 'The decision could not be saved.',
  'home.apps.title': 'Apps',
  'home.apps.chat': 'Chat',
  'home.apps.open': 'Open',
  'home.apps.installMore': 'Install more',
  'home.work.title': 'Work',
  'home.work.tasks': 'Tasks',
  'home.work.notes': 'Notes',
  'home.work.crm': 'CRM activity',
  'home.workspaces.title': 'Workspaces',
  'home.workspaces.workspaces': 'Workspaces',
  'home.workspaces.canvases': 'Canvases',
  'home.workspaces.count': 'workspaces',
  'home.workspaces.canvasCount': 'canvases',
  'home.workspaces.create': 'Create',
  'home.recentFiles.title': 'Recent files',
  'home.recentFiles.storage': 'Storage',
  'home.recentFiles.workspace': 'Workspace',
  'home.recentFiles.dataRoom': 'Data room',
  'home.actions.title': 'Needs action',
};

export type ChatHomeProps = {
  /** Chat controller. Optional for a standalone Home view that supplies `onOpenAgent`. */
  chat?: NexusChat;
  client: CommandClient;
  identity: HomeIdentity;
  cache: HomeCache;
  /**
   * The app's own data for a widget (dual rail). When the Nexus rail is denied
   * but this answers, the widget still shows the app's rows.
   */
  local?: HomeLocalLoader;
  /** Every identity the client manages (private + org memberships). */
  identities?: HomeIdentityRef[];
  /** Send a command as one of `identities`. */
  sendAs?: (
    identityKey: string,
    command: string,
    payload?: Record<string, unknown>,
  ) => Promise<unknown>;
  /** Region/gateway base URL for `/public-files/...` logos and avatars. */
  publicFilesBaseUrl?: string;
  /** Portal origin for `/static/...` app assets and file deep links. */
  portalBaseUrl?: string;
  /** Active region REST origin, used to derive the portal origin when absent. */
  regionBaseUrl?: string;
  /** This client's own Nexus OAuth client id; the Apps applet hides "Open" for it. */
  selfClientId?: string;
  /**
   * How a Recent files row opens. `auto` (default) uses `onOpenFile`, then a
   * registered `@nexus/chat-home` opener, then the Nexus portal. `host` only
   * uses `onOpenFile`/`openPath`; `portal` only uses the portal.
   */
  fileOpenMode?: HomeFileOpenMode;
  /** Optional sink for `file.open` / `file.opened` / `file.open_failed`. */
  fileOpenEvents?: HomeFileOpenEventSink;
  /** User layout: widget order / hidden ids. */
  layout?: HomeLayoutConfig;
  /** Extra applets (the public name for a home widget). */
  applets?: HomeWidgetDefinition[];
  /** Back-compat alias for `applets`. */
  widgets?: HomeWidgetDefinition[];
  /** Register the native Nexus widgets. Default true. */
  enableNativeWidgets?: boolean;
  /** Bump to force a reload (push events, returning to the view). */
  refreshToken?: number;
  locale?: string;
  /** Chat translator; falls back to English labels. */
  t?: (key: string, vars?: Record<string, unknown>) => string;
  /** Open an app agent (defaults to resuming its thread through `chat`). */
  onOpenAgent?: (agentId: string) => void | Promise<void>;
  /** Open an item's deep link (portal / app). */
  onOpenUrl?: (url: string) => void;
  /** Open a recent file in the host's file viewer. */
  onOpenFile?: (file: HomeFileRef) => void;
  /** Open an unread conversation from the Recent messages applet. */
  onOpenConversation?: (conversationId: string, agentId?: string) => void;
  /** Open a workspace row from the Workspaces applet. */
  onOpenWorkspace?: (workspaceId: string, name?: string) => void;
  /**
   * Open a canvas in the host's canvas viewer. A `folderId` selects the
   * sandboxed mini-app runtime; a `fileId` is a markdown canvas.
   */
  onOpenCanvas?: (ref: {
    fileId?: string;
    folderId?: string;
    workspaceId?: string;
    name?: string;
    mimeType?: string;
  }) => void;
  /** Create a canvas from the Workspaces applet (host shows the dialog). */
  onCreateCanvas?: () => void;
  /** Per-applet quick actions rendered in the card header. */
  appletActions?: (input: { widgetId: string; variant?: string }) => Array<{
    id: string;
    label: string;
    onClick: () => void;
  }>;
  /** Open the portal app browser ("Install more" in the Apps applet). */
  onOpenApps?: () => void;
  /** "Show all" for a widget (e.g. open the shell's Notifications view). */
  onOpenWidget?: (widgetId: string) => void;
  /** Called after a per-item action succeeds (e.g. mark-read → refresh a badge). */
  onActionPerformed?: (widgetId: string, actionId: string) => void;
  /** OS/browser notification rail state (not chat activity). */
  notificationsEnabled?: boolean;
  /** Toggle the OS/browser notification rail. */
  onToggleNotifications?: (enabled: boolean) => void;
  /** Open the client's notification settings (client-specific). */
  onConfigureNotifications?: () => void;
  /** Existing install rail: open the portal app install page. */
  onInstallApp?: (clientId: string) => void;
  /** Existing grant rail: open the elevation / permissions prompt. */
  onGrant?: (gap: HomePermissionGap) => void;
  onError?: (message: string) => void;
};

type WidgetState = {
  variant?: string;
  result: HomeWidgetResult | null;
  loading: boolean;
};

function relativeTime(iso: string | undefined, locale?: string): string | undefined {
  if (!iso) return undefined;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return undefined;
  const delta = at - Date.now();
  const abs = Math.abs(delta);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 365 * 24 * 3600e3],
    ['month', 30 * 24 * 3600e3],
    ['day', 24 * 3600e3],
    ['hour', 3600e3],
    ['minute', 60e3],
  ];
  for (const [unit, ms] of units) {
    if (abs >= ms) {
      try {
        return new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'auto' }).format(
          Math.round(delta / ms),
          unit,
        );
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function asItems(data: unknown): Record<string, unknown>[] {
  return Array.isArray(data)
    ? (data.filter((row) => row && typeof row === 'object') as Record<string, unknown>[])
    : [];
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((v) => text(v)).filter((v): v is string => Boolean(v))
    : [];
}

function initials(value: string | undefined): string {
  // Drop a parenthetical suffix ("(local:alex)") so it never becomes an initial.
  const parts = (value ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  const head = parts[0][0] ?? '';
  const tail = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return `${head}${tail}`.toUpperCase() || '?';
}

/** An email is a private identifier, never a display label for a notification. */
function isEmailString(value: string | undefined): boolean {
  return Boolean(value && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value));
}

export function ChatHome({
  chat,
  client,
  identity,
  cache,
  local,
  identities,
  sendAs,
  publicFilesBaseUrl,
  portalBaseUrl,
  regionBaseUrl,
  selfClientId,
  fileOpenMode = 'auto',
  fileOpenEvents,
  layout,
  applets,
  widgets,
  enableNativeWidgets = true,
  refreshToken = 0,
  locale,
  t,
  onOpenAgent,
  onOpenUrl,
  onOpenFile,
  onOpenConversation,
  onOpenWorkspace,
  onOpenCanvas,
  onCreateCanvas,
  appletActions,
  onOpenApps,
  onOpenWidget,
  onActionPerformed,
  notificationsEnabled,
  onToggleNotifications,
  onConfigureNotifications,
  onInstallApp,
  onGrant,
  onError,
}: ChatHomeProps) {
  /**
   * Hosts pass inline callbacks and identity objects; keep the loader graph stable
   * or every parent render would re-create `ctx` -> reload every widget.
   */
  const tRef = useRef(t);
  tRef.current = t;
  const onOpenUrlRef = useRef(onOpenUrl);
  onOpenUrlRef.current = onOpenUrl;
  const onOpenAgentRef = useRef(onOpenAgent);
  onOpenAgentRef.current = onOpenAgent;
  const onOpenFileRef = useRef(onOpenFile);
  onOpenFileRef.current = onOpenFile;
  const portalBaseUrlRef = useRef(portalBaseUrl);
  portalBaseUrlRef.current = portalBaseUrl;
  const regionBaseUrlRef = useRef(regionBaseUrl ?? publicFilesBaseUrl);
  regionBaseUrlRef.current = regionBaseUrl ?? publicFilesBaseUrl;
  const fileOpenModeRef = useRef(fileOpenMode);
  fileOpenModeRef.current = fileOpenMode;
  const fileOpenEventsRef = useRef(fileOpenEvents);
  fileOpenEventsRef.current = fileOpenEvents;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onActionPerformedRef = useRef(onActionPerformed);
  onActionPerformedRef.current = onActionPerformed;
  const sendAsRef = useRef(sendAs);
  sendAsRef.current = sendAs;
  const identitiesSignature = (identities ?? [])
    .map((row) => `${row.key}:${row.kind}:${row.orgId ?? ''}`)
    .join('|');
  const stableIdentities = useMemo<HomeIdentityRef[] | undefined>(() => {
    if (!identities?.length) return undefined;
    return identities.map((row) => ({ ...row }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identitiesSignature]);
  const cacheScope = stableIdentities?.length
    ? stableIdentities
        .map((row) => row.key)
        .sort()
        .join(',')
    : identity.key;
  const stableIdentity = useMemo<HomeIdentity>(
    () => ({
      key: identity.key,
      userId: identity.userId,
      orgId: identity.orgId,
      locale: identity.locale,
    }),
    [identity.key, identity.userId, identity.orgId, identity.locale],
  );
  const label = useCallback(
    (key: string) => (tRef.current ? tRef.current(key) : DEFAULT_LABELS[key] ?? key),
    [],
  );

  const [states, setStates] = useState<Record<string, WidgetState>>({});
  const [defs, setDefs] = useState<HomeWidgetDefinition[]>([]);
  const runIdRef = useRef(0);
  const layoutKey = JSON.stringify(layout ?? {});

  useEffect(() => {
    if (enableNativeWidgets) registerNativeHomeWidgets();
    const extra = [...(applets ?? []), ...(widgets ?? [])];
    if (extra.length) registerHomeWidgets(extra);
    setDefs(resolveHomeLayout(layout));
    // `layoutKey` serializes the user layout; an applet list identity change
    // means a host registered a new set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey, applets, widgets, enableNativeWidgets]);

  const ctx = useMemo<HomeWidgetContext>(
    () => ({
      command: { send: (command, payload) => client.send(command, payload) },
      cache,
      local,
      identity: stableIdentity,
      identities: stableIdentities,
      publicFilesBaseUrl,
      portalBaseUrl,
      selfClientId,
      locale,
      t: label,
      openConversation: (agentId) => {
        if (onOpenAgentRef.current) void onOpenAgentRef.current(agentId);
        else if (chat) void openContactThread(chat, agentId);
      },
      openUrl: (url) => onOpenUrlRef.current?.(url),
      sendAs: (key, command, payload) =>
        sendAsRef.current
          ? sendAsRef.current(key, command, payload)
          : client.send(command, payload),
      now: () => Date.now(),
    }),
    [
      client,
      cache,
      local,
      stableIdentity,
      stableIdentities,
      publicFilesBaseUrl,
      portalBaseUrl,
      selfClientId,
      locale,
      label,
      chat,
    ],
  );

  const loadOne = useCallback(
    async (def: HomeWidgetDefinition, variant: string | undefined) => {
      const runId = runIdRef.current;
      setStates((prev) => ({
        ...prev,
        [def.id]: { variant, result: prev[def.id]?.result ?? null, loading: true },
      }));
      const key = homeCacheKey(def.id, cacheScope, variant);
      const cached = await readCachedHomeWidget(cache, key);
      if (runId !== runIdRef.current) return;
      if (cached) {
        setStates((prev) => ({ ...prev, [def.id]: { variant, result: cached, loading: true } }));
      }
      const fresh = await runHomeWidget(def, ctx, { variant });
      if (runId !== runIdRef.current) return;
      await writeCachedHomeWidget(cache, key, fresh);
      setStates((prev) => ({ ...prev, [def.id]: { variant, result: fresh, loading: false } }));
    },
    [cache, ctx, cacheScope],
  );

  const loadAll = useCallback(() => {
    runIdRef.current += 1;
    for (const def of defs) {
      const variant = def.defaultVariant || def.variants?.[0]?.id;
      void loadOne(def, variant).catch((error: unknown) => {
        onErrorRef.current?.(error instanceof Error ? error.message : String(error));
      });
    }
  }, [defs, loadOne]);

  useEffect(() => {
    loadAll();
    return () => {
      runIdRef.current += 1;
    };
  }, [loadAll, refreshToken]);

  const switchVariant = useCallback(
    (def: HomeWidgetDefinition, variant: HomeWidgetVariant) => {
      runIdRef.current += 1;
      void loadOne(def, variant.id).catch((error: unknown) =>
        onErrorRef.current?.(error instanceof Error ? error.message : String(error)),
      );
    },
    [loadOne],
  );

  const openAgent = useCallback(
    (agentId: string) => {
      const run = onOpenAgentRef.current
        ? Promise.resolve(onOpenAgentRef.current(agentId))
        : chat
          ? openContactThread(chat, agentId)
          : Promise.resolve();
      void run.catch((error: unknown) =>
        onErrorRef.current?.(error instanceof Error ? error.message : String(error)),
      );
    },
    [chat],
  );

  const openFile = useCallback((file: HomeFileRef) => {
    const hostOpenUrl = onOpenUrlRef.current;
    void openHomeFile(file, {
      mode: fileOpenModeRef.current,
      onOpenFile: onOpenFileRef.current,
      // Leave the sink undefined when the host has none, so `openHomeFile` can
      // use its own `window.open` fallback instead of silently doing nothing.
      onOpenUrl: hostOpenUrl ? (url) => hostOpenUrl(url) : undefined,
      portalBaseUrl: portalBaseUrlRef.current,
      regionBaseUrl: regionBaseUrlRef.current,
      events: fileOpenEventsRef.current,
    });
  }, []);

  const runAction = useCallback(
    async (
      def: HomeWidgetDefinition,
      variant: string | undefined,
      action: HomeWidgetItemAction,
      item: unknown,
    ) => {
      try {
        await action.perform(ctx, item);
        onActionPerformedRef.current?.(def.id, action.id);
      } catch (error) {
        onErrorRef.current?.(error instanceof Error ? error.message : String(error));
      }
      await loadOne(def, variant);
    },
    [ctx, loadOne],
  );

  const [review, setReview] = useState<HomeWidgetReview | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const submitReview = useCallback(
    async (decision: 'approve' | 'deny') => {
      if (!review) return;
      const spec = decision === 'approve' ? review.approve : review.deny;
      if (!spec) return;
      setReviewBusy(true);
      setReviewError(null);
      try {
        const payload: Record<string, unknown> = { ...(spec.payload ?? {}) };
        if (decision === 'deny') {
          const field = review.deny?.commentField ?? 'comment';
          const comment = reviewComment.trim();
          if (comment) payload[field] = comment;
        }
        await sendAsIdentityKey(ctx, review.identityKey, spec.command, payload);
        setReview(null);
        setReviewComment('');
        onActionPerformedRef.current?.('recent-messages', decision);
        loadAll();
      } catch (error) {
        setReviewError(error instanceof Error ? error.message : label('home.review.failed'));
      } finally {
        setReviewBusy(false);
      }
    },
    [review, reviewComment, ctx, label, loadAll],
  );

  if (!defs.length) return null;

  return (
    <div className="nexus-chat-home">
      <div className="nexus-chat-home__head">
        <h2>{label('home.title')}</h2>
        <button type="button" className="nexus-chat__btn" onClick={loadAll}>
          {label('home.refresh')}
        </button>
      </div>
      <div className="nexus-chat-home__grid">
        {defs.map((def) => {
          const state = states[def.id];
          const activeVariant =
            state?.variant || def.defaultVariant || def.variants?.[0]?.id;
          return (
            <AppletErrorBoundary key={def.id} label={label(def.titleKey)}>
              <section className="nexus-chat-home__card" aria-label={label(def.titleKey)}>
              <header className="nexus-chat-home__card-head">
                <h3>{label(def.titleKey)}</h3>
                {def.id === 'notifications' ? (
                  <div className="nexus-chat-home__card-actions">
                    {typeof notificationsEnabled === 'boolean' ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notificationsEnabled}
                        className={`nexus-chat-home__switch${
                          notificationsEnabled ? ' is-on' : ''
                        }`}
                        title={label('home.notifications.configure')}
                        onClick={() => onToggleNotifications?.(!notificationsEnabled)}
                        disabled={!onToggleNotifications}
                      >
                        <span className="nexus-chat-home__switch-knob" aria-hidden="true" />
                        <span>
                          {label(
                            notificationsEnabled ? 'home.notifications.on' : 'home.notifications.off',
                          )}
                        </span>
                      </button>
                    ) : null}
                    {onConfigureNotifications ? (
                      <button
                        type="button"
                        className="nexus-chat-home__iconbtn"
                        title={label('home.notifications.configure')}
                        aria-label={label('home.notifications.configure')}
                        onClick={onConfigureNotifications}
                      >
                        <span aria-hidden="true">⚙</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {(() => {
                  const actions =
                    appletActions?.({ widgetId: def.id, variant: activeVariant }) ??
                    (def.id === 'workspaces' && onCreateCanvas
                      ? [{ id: 'create', label: label('home.workspaces.create'), onClick: onCreateCanvas }]
                      : []);
                  if (!actions.length) return null;
                  return (
                    <div className="nexus-chat-home__card-actions">
                      {actions.map((action) => (
                        <button
                          key={action.id}
                          type="button"
                          className="nexus-chat-home__variant"
                          onClick={action.onClick}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  );
                })()}
                {def.variants?.length ? (
                  <div className="nexus-chat-home__variants" role="tablist">
                    {def.variants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        role="tab"
                        aria-selected={variant.id === activeVariant}
                        className={`nexus-chat-home__variant${
                          variant.id === activeVariant ? ' is-on' : ''
                        }`}
                        onClick={() => switchVariant(def, variant)}
                      >
                        {label(variant.titleKey)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </header>
              <HomeCardBody
                def={def}
                state={state}
                label={label}
                locale={locale}
                selfClientId={selfClientId}
                openAgent={openAgent}
                openFile={openFile}
                onOpenConversation={(conversationId, agentId) => {
                  if (onOpenConversation) onOpenConversation(conversationId, agentId);
                  else if (agentId) openAgent(agentId);
                }}
                onOpenWorkspace={onOpenWorkspace}
                onOpenCanvas={onOpenCanvas}
                onOpenApps={onOpenApps}
                onReview={(next) => {
                  setReviewError(null);
                  setReviewComment('');
                  setReview(next);
                }}
                onOpenUrl={onOpenUrl}
                onInstallApp={onInstallApp}
                onGrant={onGrant}
                onOpenWidget={onOpenWidget}
                onAction={(action, item) => void runAction(def, activeVariant, action, item)}
                onRetry={() => void loadOne(def, activeVariant)}
              />
              </section>
            </AppletErrorBoundary>
          );
        })}
      </div>
      {review ? (
        <div className="nexus-chat-review-overlay" role="dialog" aria-modal="true" aria-label={review.title}>
          <div className="nexus-chat-review">
            <h3>{review.title}</h3>
            {review.summary ? <p className="nexus-chat-review__summary">{review.summary}</p> : null}
            {review.details?.length ? (
              <dl className="nexus-chat-review__details">
                {review.details.map((row) => (
                  <div key={`${row.label}:${row.value}`}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {reviewError ? (
              <p className="nexus-chat-review__error" role="alert">
                {reviewError}
              </p>
            ) : null}
            {review.deny ? (
              <label className="nexus-chat-review__comment">
                <span>{label('home.review.comment')}</span>
                <textarea
                  value={reviewComment}
                  onChange={(event) => setReviewComment(event.target.value)}
                  rows={3}
                />
              </label>
            ) : null}
            <div className="nexus-chat-review__actions">
              <button type="button" onClick={() => setReview(null)} disabled={reviewBusy}>
                {label('home.review.cancel')}
              </button>
              {review.deny ? (
                <button type="button" onClick={() => void submitReview('deny')} disabled={reviewBusy}>
                  {label('home.review.deny')}
                </button>
              ) : null}
              {review.approve ? (
                <button
                  type="button"
                  className="is-primary"
                  onClick={() => void submitReview('approve')}
                  disabled={reviewBusy}
                >
                  {label('home.review.approve')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function HomeCardBody({
  def,
  state,
  label,
  locale,
  selfClientId,
  openAgent,
  openFile,
  onOpenConversation,
  onReview,
  onOpenWorkspace,
  onOpenCanvas,
  onOpenApps,
  onOpenUrl,
  onInstallApp,
  onGrant,
  onOpenWidget,
  onAction,
  onRetry,
}: {
  def: HomeWidgetDefinition;
  state: WidgetState | undefined;
  label: (key: string) => string;
  locale?: string;
  selfClientId?: string;
  openAgent: (agentId: string) => void;
  openFile: (file: HomeFileRef) => void;
  onOpenConversation: (conversationId: string, agentId?: string) => void;
  onReview: (review: HomeWidgetReview) => void;
  onOpenWorkspace?: (workspaceId: string, name?: string) => void;
  onOpenCanvas?: (ref: {
    fileId?: string;
    folderId?: string;
    workspaceId?: string;
    name?: string;
    mimeType?: string;
  }) => void;
  onCreateCanvas?: () => void;
  onOpenApps?: () => void;
  onOpenUrl?: (url: string) => void;
  onInstallApp?: (clientId: string) => void;
  onGrant?: (gap: HomePermissionGap) => void;
  onOpenWidget?: (widgetId: string) => void;
  onAction: (action: HomeWidgetItemAction, item: unknown) => void;
  onRetry: () => void;
}) {
  if (!state?.result) {
    return <p className="nexus-chat-home__muted">{label('home.loading')}</p>;
  }
  const { result } = state;
  if (result.status === 'permission' && result.gap) {
    const gap = result.gap;
    return (
      <div className="nexus-chat-home__gap">
        <p>{gap.message}</p>
        {gap.kind === 'install_app' ? (
          <button
            type="button"
            className="nexus-chat__btn"
            onClick={() => onInstallApp?.(gap.clientId)}
            disabled={!onInstallApp}
          >
            {label('home.install')}
          </button>
        ) : (
          <button
            type="button"
            className="nexus-chat__btn"
            onClick={() => onGrant?.(gap)}
            disabled={!onGrant}
          >
            {label('home.grant')}
          </button>
        )}
      </div>
    );
  }
  if (result.status === 'error') {
    return (
      <div className="nexus-chat-home__gap">
        <p>{result.error?.message || label('home.empty')}</p>
        <button type="button" className="nexus-chat__btn" onClick={onRetry}>
          {label('home.retry')}
        </button>
      </div>
    );
  }
  const items = asItems(result.data);
  const actionsFor = (item: unknown): HomeWidgetItemAction[] =>
    def.itemActions?.(item) ?? [];
  const stats = result.stats ?? [];
  const showAll =
    result.total !== undefined && result.total > items.length && Boolean(onOpenWidget);
  const footer =
    stats.length || showAll ? (
      <div className="nexus-chat-home__footer">
        {stats.length ? (
          <div className="nexus-chat-home__stats">
            {stats.map((stat) => (
              <span
                key={stat.id}
                className={`nexus-chat-home__stat nexus-chat-home__stat--${
                  stat.tone ?? 'muted'
                }`}
              >
                <strong>{stat.value}</strong> {label(stat.labelKey)}
              </span>
            ))}
          </div>
        ) : null}
        {showAll ? (
          <button
            type="button"
            className="nexus-chat-home__showall"
            onClick={() => onOpenWidget?.(def.id)}
          >
            {label('home.showAll')}
          </button>
        ) : null}
      </div>
    ) : null;

  if (result.status === 'empty') {
    return (
      <>
        <p className="nexus-chat-home__muted">{label('home.empty')}</p>
        {footer}
        {def.id === 'apps' && onOpenApps ? (
          <div className="nexus-chat-home__footer">
            <button
              type="button"
              className="nexus-chat-home__showall"
              onClick={onOpenApps}
            >
              {label('home.apps.installMore')}
            </button>
          </div>
        ) : null}
      </>
    );
  }

  if (def.id === 'workspaces') {
    return (
      <>
        <ul className="nexus-chat-home__list">
          {items.map((item, index) => {
            const id = text(item.id) || String(index);
            const kind = text(item.kind);
            const workspaceId = text(item.workspaceId);
            const fileId = text(item.fileId);
            const folderId = text(item.folderId);
            const fileName = text(item.fileName) || text(item.title) || 'canvas.md';
            const plan = item.plan === true;
            const when = relativeTime(text(item.updatedAt), locale);
            const onActivate = () => {
              if (kind === 'canvas') {
                if (onOpenCanvas && (fileId || folderId)) {
                  onOpenCanvas({
                    ...(fileId ? { fileId } : {}),
                    ...(folderId ? { folderId } : {}),
                    workspaceId,
                    name: fileName,
                    mimeType: text(item.mimeType) || 'text/markdown',
                  });
                  return;
                }
                if (fileId) {
                  openFile({
                    id: fileId,
                    name: fileName,
                    mimeType: text(item.mimeType) || 'text/markdown',
                  });
                  return;
                }
              }
              if (workspaceId) onOpenWorkspace?.(workspaceId, text(item.title));
            };
            return (
              <li key={id} className="nexus-chat-home__row">
                <span className="nexus-chat-home__avatar nexus-chat-home__avatar--fallback">
                  {initials(text(item.title))}
                </span>
                <button
                  type="button"
                  className="nexus-chat-home__row-main"
                  onClick={onActivate}
                  disabled={!workspaceId && !fileId && !folderId}
                >
                  <strong>{text(item.title)}</strong>
                  {text(item.subtitle) ? (
                    <span className="nexus-chat-home__muted">{String(item.subtitle)}</span>
                  ) : null}
                </button>
                <div className="nexus-chat-home__row-meta">
                  {plan ? <span className="nexus-chat-home__badge">plan</span> : null}
                  {text(item.identityLabel) ? (
                    <span className="nexus-chat-home__identity">{String(item.identityLabel)}</span>
                  ) : null}
                  {when ? <span>{when}</span> : null}
                </div>
              </li>
            );
          })}
        </ul>
        {footer}
      </>
    );
  }

  if (def.id === 'recent-messages') {
    return (
      <>
        <ul className="nexus-chat-home__list">
          {items.map((item, index) => {
            const id = text(item.id) || String(index);
            const reviewData = item.review as HomeWidgetReview | undefined;
            const conversationId = text(item.conversationId);
            const agentId = text(item.agentId);
            const unread = typeof item.unreadCount === 'number' ? item.unreadCount : undefined;
            const when = relativeTime(text(item.updatedAt), locale);
            const onActivate = () => {
              if (reviewData) onReview(reviewData);
              else if (conversationId) onOpenConversation(conversationId, agentId);
            };
            return (
              <li key={id} className="nexus-chat-home__row nexus-chat-home__recent">
                <SafeImage
                  src={text(item.avatarUrl)}
                  className="nexus-chat-home__avatar"
                  fallback={
                    <span className="nexus-chat-home__avatar nexus-chat-home__avatar--fallback">
                      {initials(text(item.title))}
                    </span>
                  }
                />
                <button
                  type="button"
                  className="nexus-chat-home__row-main"
                  onClick={onActivate}
                  disabled={!reviewData && !conversationId}
                >
                  <strong>{text(item.title)}</strong>
                  {text(item.subtitle) ? (
                    <span className="nexus-chat-home__muted">{String(item.subtitle)}</span>
                  ) : null}
                </button>
                <div className="nexus-chat-home__row-meta">
                  {text(item.identityLabel) ? (
                    <span className="nexus-chat-home__identity">{String(item.identityLabel)}</span>
                  ) : null}
                  {unread ? <span className="nexus-chat-home__count">{unread}</span> : null}
                  {when ? <span>{when}</span> : null}
                  {reviewData ? (
                    <button
                      type="button"
                      className="nexus-chat-home__linkbtn"
                      onClick={() => onReview(reviewData)}
                    >
                      {label('home.review.open')}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {footer}
      </>
    );
  }

  if (def.id === 'notifications') {
    return (
      <>
        <ul className="nexus-chat-home__list">
          {items.map((item, index) => {
            const id = text(item.id) || String(index);
            const read = item.read === true;
            const priority = text(item.priority);
            const sourceLabel = text(item.sourceLabel);
            const avatarLabel = isEmailString(sourceLabel) ? undefined : sourceLabel;
            const body = text(item.body);
            const when = relativeTime(text(item.createdAt), locale);
            const tags = stringList(item.tags);
            const markRead = actionsFor(item).find((action) => action.id === 'mark-read');
            return (
              <li
                key={id}
                className={`nexus-chat-home__notif${read ? '' : ' is-unread'}`}
              >
                <SafeImage
                  src={text(item.avatarUrl)}
                  className="nexus-chat-home__avatar"
                  fallback={
                    <span className="nexus-chat-home__avatar nexus-chat-home__avatar--fallback">
                      {initials(avatarLabel || text(item.title))}
                    </span>
                  }
                />
                <div className="nexus-chat-home__notif-copy">
                  <div className="nexus-chat-home__notif-title">
                    {priority ? (
                      <span
                        className={`nexus-chat-home__priority nexus-chat-home__priority--${priority.toLowerCase()}`}
                      >
                        {priority}
                      </span>
                    ) : null}
                    <strong>{text(item.title)}</strong>
                  </div>
                  {body ? (
                    <p className="nexus-chat-home__clamp">{body}</p>
                  ) : null}
                  {tags.length ? (
                    <span className="nexus-chat-home__tags">
                      {tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="nexus-chat-home__tag">
                          {tag}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </div>
                <div className="nexus-chat-home__row-meta">
                  {text(item.identityLabel) ? (
                    <span className="nexus-chat-home__identity">{String(item.identityLabel)}</span>
                  ) : null}
                  {when ? <span>{when}</span> : null}
                  {!read && markRead ? (
                    <button
                      type="button"
                      className="nexus-chat-home__linkbtn"
                      onClick={() => onAction(markRead, item)}
                    >
                      {label(markRead.titleKey)}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {footer}
      </>
    );
  }

  if (def.id === 'apps') {
    return (
      <>
        <ul className="nexus-chat-home__list">
          {items.map((item, index) => {
            const clientId = text(item.clientId) || String(index);
            const name = text(item.name);
            const agents = Array.isArray(item.agents)
              ? (item.agents as Record<string, unknown>[])
              : [];
            const firstAgentId = agents.length ? text(agents[0].id) : undefined;
            const homepage = text(item.homepageUrl);
            const isSelf =
              item.isSelf === true || Boolean(selfClientId && clientId === selfClientId);
            // Only a public manifest homepage is an app URL. A portal settings
            // page is not, and the current client's own entry has no useful
            // "Open" action (it is already inside that app).
            const hasPublicUrl = Boolean(homepage);
            const openUrl = hasPublicUrl && !isSelf ? homepage : undefined;
            const chatAgentId = hasPublicUrl ? firstAgentId : undefined;
            const logo = text(item.logoUrl);
            return (
              <li key={clientId} className="nexus-chat-home__app">
                <SafeImage
                  src={logo}
                  className="nexus-chat-home__logo"
                  fallback={
                    <span className="nexus-chat-home__logo nexus-chat-home__logo--fallback">
                      {initials(name)}
                    </span>
                  }
                />
                <div
                  className="nexus-chat-home__app-body"
                  onClick={openUrl ? () => onOpenUrl?.(openUrl) : undefined}
                  style={openUrl ? { cursor: 'pointer' } : undefined}
                >
                  <strong>{name}</strong>
                  {text(item.tagline) ? (
                    <span className="nexus-chat-home__muted">{String(item.tagline)}</span>
                  ) : null}
                </div>
                <div className="nexus-chat-home__app-actions">
                  {chatAgentId ? (
                    <button
                      type="button"
                      className="nexus-chat__btn"
                      onClick={() => openAgent(chatAgentId)}
                    >
                      {label('home.apps.chat')}
                    </button>
                  ) : null}
                  {openUrl ? (
                    <button
                      type="button"
                      className="nexus-chat__btn"
                      onClick={() => onOpenUrl?.(openUrl)}
                      disabled={!onOpenUrl}
                    >
                      {label('home.apps.open')}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        {footer}
        {onOpenApps ? (
          <div className="nexus-chat-home__footer">
            <button
              type="button"
              className="nexus-chat-home__showall"
              onClick={onOpenApps}
            >
              {label('home.apps.installMore')}
            </button>
          </div>
        ) : null}
      </>
    );
  }

  const isRecentFiles = def.id === 'recent-files';
  const isWork = def.id === 'work';

  return (
    <>
      <ul className="nexus-chat-home__list">
        {items.map((item, index) => {
          const id = text(item.id) || text(item.clientId) || String(index);
          const title = text(item.title) || text(item.name) || text(item.leadTitle) || id;
          const subtitle = text(item.subtitle) || text(item.body) || text(item.tagline);
          const when = relativeTime(
            text(item.updatedAt) || text(item.createdAt) || text(item.dueAt),
            locale,
          );
          const deepLink = text(item.deepLink) || text(item.openPath);
          const source = text(item.source) as
            | 'storage'
            | 'workspace'
            | 'data_room'
            | undefined;
          const sourceLabel = isRecentFiles
            ? text(item.sourceName) ||
              (source === 'data_room'
                ? label('home.recentFiles.dataRoom')
                : source === 'workspace'
                  ? label('home.recentFiles.workspace')
                  : label('home.recentFiles.storage'))
            : undefined;
          const actions = actionsFor(item);
          const onActivate = () => {
            if (isRecentFiles) {
              // Canvas documents open in the canvas viewer when the host wires it;
              // every other file opens in the file viewer / explorer.
              if (text(item.kind) === 'canvas' && onOpenCanvas) {
                const folderId = text(item.folderId);
                onOpenCanvas({
                  ...(folderId ? { folderId } : { fileId: text(item.fileId) || id }),
                  workspaceId: text(item.workspaceId),
                  name: text(item.name) || title,
                  mimeType: text(item.contentType),
                });
                return;
              }
              const url = text(item.url);
              openFile({
                id,
                name: text(item.name) || title,
                mimeType: text(item.contentType),
                url,
                downloadUrl: url,
                openPath: text(item.openPath),
                workspaceId: text(item.workspaceId) || undefined,
                folderId: text(item.folderId) || undefined,
                source,
                sourceId: text(item.sourceId) || undefined,
                sourceName: text(item.sourceName) || undefined,
                kind: text(item.kind) === 'canvas' ? 'canvas' : 'file',
                identityKey: text(item.identityKey) || undefined,
                identityLabel: text(item.identityLabel) || undefined,
                identityKind:
                  text(item.identityKind) === 'org'
                    ? 'org'
                    : text(item.identityKind) === 'private'
                      ? 'private'
                      : undefined,
              });
              return;
            }
            if (isWork) {
              // Let the owning app open its own object page. The resolver gets
              // the object type/app id and the mapped row, so it can use the
              // same view path it declares in its Nexus manifest.
              void resolveHomeObjectView({
                id,
                type: text(item.type) || undefined,
                kind: text(item.kind) || undefined,
                appId: text(item.appId) || undefined,
                providerId: text(item.providerId) || undefined,
                source: text(item.source) || undefined,
                label: title,
                row: item,
              }).then((url) => {
                const target = url || deepLink;
                if (target) onOpenUrl?.(target);
              });
              return;
            }
            if (deepLink) onOpenUrl?.(deepLink);
          };
          return (
            <li key={id} className="nexus-chat-home__row">
              <button
                type="button"
                className="nexus-chat-home__row-main"
                onClick={onActivate}
                disabled={!deepLink && !isRecentFiles && !isWork}
              >
                <strong>{title}</strong>
                {sourceLabel ? (
                  <span className="nexus-chat-home__source">{sourceLabel}</span>
                ) : null}
                {subtitle ? <span className="nexus-chat-home__muted">{subtitle}</span> : null}
              </button>
              <div className="nexus-chat-home__row-meta">
                {text(item.identityLabel) ? (
                  <span className="nexus-chat-home__identity">{String(item.identityLabel)}</span>
                ) : null}
                {text(item.status) ? <span>{String(item.status)}</span> : null}
                {when ? <span>{when}</span> : null}
                {actions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    className="nexus-chat-home__linkbtn"
                    onClick={() => onAction(action, item)}
                  >
                    {label(action.titleKey)}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      {footer}
    </>
  );
}

/** Image that degrades to its fallback when the URL is missing or fails to load. */
function SafeImage({
  src,
  alt,
  className,
  fallback,
}: {
  src?: string;
  alt?: string;
  className?: string;
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) return <>{fallback ?? null}</>;
  return (
    <img
      src={src}
      alt={alt ?? ''}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
