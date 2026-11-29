import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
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
  tagline?: string;
  agents: HomeAppAgent[];
  /** Agents that already have this app enabled (app-install rows). */
  installedOnAgentIds: string[];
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
    homepageUrl: firstStr(
      rec.clientHomepageUrl,
      rec.homepageUrl,
      asRecord(rec.portalLauncher).url,
    ),
    tagline: firstStr(rec.clientTagline, rec.tagline),
  };
}

/**
 * Installed Nexus apps with their app-owned agents, merged across every
 * identity the client manages so an app installed in an org membership is not
 * invisible while the private identity is active.
 */
export const appsWidget: HomeWidgetDefinition<HomeAppItem[]> = {
  id: 'apps',
  titleKey: 'home.apps.title',
  order: 20,
  refreshOn: ['app-install', 'app-grant', 'agent'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeAppItem[]>> {
    const identities = appletIdentities(ctx, 'all');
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
        let grantsRaw: unknown;
        try {
          grantsRaw = unwrapCommandResult(
            await sendAsIdentity(ctx, identity, 'anx.oauth2.grants.list', {
              status: 'active',
              limit: 100,
            }),
          );
        } catch (error) {
          failed += 1;
          if (!firstError) firstError = error;
          return;
        }

        const [orgAgents, publicAgents, installs] = await Promise.all([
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
            sendAsIdentity(ctx, identity, 'anx.ai-agents.app-installs.list', {}).then(
              unwrapCommandResult,
            ),
          ),
        ]);
        if (!orgAgents.ok || !publicAgents.ok || !installs.ok) anyAgentRailFailed = true;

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

        const installsByApp = new Map<string, string[]>();
        if (installs.ok) {
          for (const raw of listFrom(installs.value, 'installs')) {
            const rec = asRecord(raw);
            if (rec.enabled === false) continue;
            const clientId = firstStr(rec.oauthClientId, rec.clientId);
            const target = asRecord(rec.target);
            const agentId = firstStr(target.veId, target.systemKey, rec.targetKey);
            if (!clientId) continue;
            const bucket = installsByApp.get(clientId) ?? [];
            if (agentId && !bucket.includes(agentId)) bucket.push(agentId);
            installsByApp.set(clientId, bucket);
          }
        }

        for (const raw of listFrom(grantsRaw, 'items', 'grants')) {
          const base = appOf(raw);
          if (!base) continue;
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
          }
          for (const agentId of installsByApp.get(base.clientId) ?? []) {
            current.installedOnAgentIds.add(agentId);
          }
          appsById.set(base.clientId, current);
        }
      }),
    );

    const apps: HomeAppItem[] = Array.from(appsById.values()).map((app) => ({
      clientId: app.clientId,
      name: app.name,
      logoUrl: app.logoUrl,
      homepageUrl: app.homepageUrl,
      tagline: app.tagline,
      agents: Array.from(app.agents.values()),
      installedOnAgentIds: Array.from(app.installedOnAgentIds),
    }));

    // App logos are region-relative paths (`/public-files/...`) or portal
    // assets (`/static/...`). Absolutize them against the right origin (or
    // resolve a legacy file id) so the browser can cache the image normally; a
    // bare path against the app origin is what renders as a broken placeholder.
    const brandingLogos = new Map<string, string>();
    await Promise.all(
      apps
        .filter((app) => !app.logoUrl)
        .map(async (app) => {
          try {
            const body = asRecord(
              unwrapCommandResult(
                await ctx.command.send('anx.oauth2.client.public-branding', {
                  clientId: app.clientId,
                }),
              ),
            );
            const ref = firstStr(body.logoFileRef, body.logoUrl);
            if (ref) brandingLogos.set(app.clientId, ref);
          } catch {
            // A missing logo falls back to the app's initials.
          }
        }),
    );
    const withLogos = await Promise.all(
      apps.map(async (app) => ({
        ...app,
        logoUrl: await resolveLogoUrl(app.logoUrl || brandingLogos.get(app.clientId), {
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
