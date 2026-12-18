import type { HomeWidgetContext, HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import {
  asRecord,
  firstStr,
  listFrom,
  str,
  unwrapCommandResult,
} from '../command.js';
import { resolveLogoUrl } from '../assets.js';
import { appletIdentities, sendAsIdentity } from '../identities.js';

export type HomeAppAgent = {
  /** Agent id used to start/resume a conversation. */
  id: string;
  /** Region virtual-employee contract id (when present). */
  employeeId?: string;
  name: string;
  title?: string;
  avatarUrl?: string;
};

export type HomeAppItem = {
  clientId: string;
  name: string;
  logoUrl?: string;
  homepageUrl?: string;
  /** Portal page for this app's settings (connected apps), when the host supplies a portal origin. */
  settingsUrl?: string;
  tagline?: string;
  agents: HomeAppAgent[];
  /** Agents that already have this app enabled (app-install rows). */
  installedOnAgentIds: string[];
  /** True when this entry is the client the dashboard itself is running in. */
  isSelf?: boolean;
};

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

async function settle<T>(fn: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

function agentOf(raw: unknown): HomeAppAgent | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.employeeId, rec.id, rec._id);
  const name = firstStr(rec.name, rec.title);
  if (!id || !name) return null;
  const pictures = listFrom(rec, 'profilePictures');
  const primary = pictures.find((p) => asRecord(p).primary === true) ?? pictures[0];
  return {
    id,
    employeeId: firstStr(rec.employeeId),
    name,
    title: str(rec.title),
    avatarUrl: firstStr(rec.profilePictureUrl, asRecord(primary).url) || undefined,
  };
}

function appOf(raw: unknown): Omit<HomeAppItem, 'agents' | 'installedOnAgentIds'> | null {
  const rec = asRecord(raw);
  const clientId = firstStr(rec.clientId, rec.oauthClientId, rec.appClientId);
  const name = firstStr(rec.clientName, rec.name, rec.appName);
  if (!clientId || !name) return null;
  return {
    clientId,
    name,
    logoUrl: firstStr(rec.clientLogoFileRef, rec.logoUrl, rec.logoFileRef),
    // Only the manifest's public homepage counts as an app URL. A portal
    // launcher/settings path is not a public app surface, so it must not make
    // "Open" appear for a brain or another non-UI app.
    homepageUrl: firstStr(rec.clientHomepageUrl, rec.homepageUrl),
    tagline: firstStr(rec.clientTagline, rec.tagline),
  };
}

/** Portal page for an app's connected-apps settings, keyed by the active identity kind. */
function settingsUrlFor(
  ctx: HomeWidgetContext,
  clientId: string,
  kind: 'private' | 'org',
): string | undefined {
  const portal = (ctx.portalBaseUrl ?? '').trim().replace(/\/+$/, '');
  if (!portal) return undefined;
  const path = kind === 'org' ? '/b2b/compliance/connected-apps' : '/user/settings/connected-apps';
  return `${portal}${path}?clientId=${encodeURIComponent(clientId)}`;
}

/**
 * Installed Nexus apps with their app-owned agents.
 *
 * The list is the union of:
 *  - the apps the caller holds an active grant for (`anx.oauth2.grants.list`), and
 *  - every app installed on an agent (`anx.ai-agents.app-installs.list-installed`,
 *    the app-safe read that returns the caller's own scope with public branding),
 *    which is how a dependency brain (e.g. a brain app) shows up without a direct grant.
 *
 * Merged across every identity the client manages so an app installed in an
 * org membership is not invisible while the private identity is active.
 */
export const appsWidget: HomeWidgetDefinition<HomeAppItem[]> = {
  id: 'apps',
  titleKey: 'home.apps.title',
  order: 20,
  refreshOn: ['app-install', 'app-grant', 'agent'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeAppItem[]>> {
    const identities = appletIdentities(ctx, 'all');
    const activeKind =
      ctx.identities?.find((identity) => identity.key === ctx.identity.key)?.kind ?? 'private';
    const appsById = new Map<
      string,
      Omit<HomeAppItem, 'agents' | 'installedOnAgentIds'> & {
        agents: Map<string, HomeAppAgent>;
        installedOnAgentIds: Set<string>;
      }
    >();
    let failed = 0;
    let anyAgentRailFailed = false;
    let firstError: unknown;

    await Promise.all(
      identities.map(async (identity) => {
        const grants = await settle(() =>
          sendAsIdentity(ctx, identity, 'anx.oauth2.grants.list', {
            status: 'active',
            limit: 100,
          }).then(unwrapCommandResult),
        );
        if (!grants.ok) {
          failed += 1;
          if (!firstError) firstError = grants.error;
        }

        const [orgAgents, publicAgents, installed] = await Promise.all([
          settle(() =>
            sendAsIdentity(ctx, identity, 'anx.ai-agents.virtual-employees.list', {}).then(
              unwrapCommandResult,
            ),
          ),
          settle(() =>
            sendAsIdentity(ctx, identity, 'anx.ai-agents.virtual-employees.list-public', {}).then(
              unwrapCommandResult,
            ),
          ),
          settle(() =>
            sendAsIdentity(ctx, identity, 'anx.ai-agents.app-installs.list-installed', {}).then(
              unwrapCommandResult,
            ),
          ),
        ]);
        if (!orgAgents.ok || !publicAgents.ok || !installed.ok) anyAgentRailFailed = true;

        const agentsById = new Map<string, HomeAppAgent & { oauthClientId?: string }>();
        for (const rail of [orgAgents, publicAgents]) {
          if (!rail.ok) continue;
          for (const raw of listFrom(rail.value, 'virtualEmployees', 'employees', 'agents')) {
            const rec = asRecord(raw);
            const agent = agentOf(rec);
            if (!agent) continue;
            const key = agent.employeeId || agent.id;
            if (agentsById.has(key)) continue;
            agentsById.set(key, {
              ...agent,
              oauthClientId: firstStr(rec.oauthClientId, rec.appClientId),
            });
          }
        }

        const upsert = (base: Omit<HomeAppItem, 'agents' | 'installedOnAgentIds'>) => {
          const current =
            appsById.get(base.clientId) ??
            {
              ...base,
              agents: new Map<string, HomeAppAgent>(),
              installedOnAgentIds: new Set<string>(),
            };
          // Prefer the first non-empty branding field; every identity sees the
          // same public app metadata, so this only guards a partial row.
          if (!current.logoUrl && base.logoUrl) current.logoUrl = base.logoUrl;
          if (!current.homepageUrl && base.homepageUrl) current.homepageUrl = base.homepageUrl;
          if (!current.tagline && base.tagline) current.tagline = base.tagline;
          for (const agent of agentsById.values()) {
            if (agent.oauthClientId !== base.clientId) continue;
            const key = agent.employeeId || agent.id;
            if (!current.agents.has(key)) {
              const { oauthClientId: _drop, ...rest } = agent;
              current.agents.set(key, rest);
            }
            current.installedOnAgentIds.add(key);
          }
          appsById.set(base.clientId, current);
        };

        if (grants.ok) {
          for (const raw of listFrom(grants.value, 'items', 'grants')) {
            const base = appOf(raw);
            if (base) upsert(base);
          }
        }

        // Installed apps that are not in the grant list (e.g. a dependency
        // brain). The app-safe read already carries the public name/logo.
        if (installed.ok) {
          for (const raw of listFrom(installed.value, 'installs')) {
            const rec = asRecord(raw);
            const clientId = firstStr(rec.clientId, rec.oauthClientId);
            if (!clientId) continue;
            upsert({
              clientId,
              name: firstStr(rec.name, rec.clientName) || clientId,
              logoUrl: firstStr(rec.logoFileRef, rec.iconUrl, rec.logoUrl),
              homepageUrl: firstStr(rec.homepageUrl),
              tagline: firstStr(rec.tagline),
            });
          }
        }
      }),
    );

    const apps: HomeAppItem[] = Array.from(appsById.values()).map((app) => ({
      clientId: app.clientId,
      name: app.name,
      logoUrl: app.logoUrl,
      homepageUrl: app.homepageUrl,
      settingsUrl: settingsUrlFor(ctx, app.clientId, activeKind),
      tagline: app.tagline,
      agents: Array.from(app.agents.values()),
      installedOnAgentIds: Array.from(app.installedOnAgentIds),
      isSelf: Boolean(ctx.selfClientId && app.clientId === ctx.selfClientId),
    }));

    // App logos are region-relative paths (`/public-files/...`) or portal
    // assets (`/static/...`). Absolutize them against the right origin (or
    // resolve a legacy file id) so the browser can cache the image normally; a
    // bare path against the app origin is what renders as a broken placeholder.
    const withLogos = await Promise.all(
      apps.map(async (app) => ({
        ...app,
        logoUrl: await resolveLogoUrl(app.logoUrl, {
          baseUrl: ctx.publicFilesBaseUrl,
          portalBaseUrl: ctx.portalBaseUrl,
          command: ctx.command,
        }),
      })),
    );

    if (!withLogos.length) {
      // Every identity failed: surface the first access error so the renderer can
      // show the install/grant rail instead of a silent empty block.
      if (firstError && failed === identities.length) throw firstError;
      return { status: 'empty', data: [], partial: failed > 0 };
    }
    return {
      status: 'ok',
      data: withLogos,
      partial: failed > 0 || anyAgentRailFailed,
    };
  },
};
