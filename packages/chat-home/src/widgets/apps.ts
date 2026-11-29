import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import {
  asRecord,
  firstStr,
  listFrom,
  str,
  unwrapCommandResult,
} from '../command.js';
import { resolveLogoUrl } from '../assets.js';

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
  const primary =
    pictures.find((p) => asRecord(p).primary === true) ?? pictures[0];
  return {
    id,
    employeeId: firstStr(rec.employeeId),
    name,
    title: str(rec.title),
    avatarUrl:
      firstStr(rec.profilePictureUrl, asRecord(primary).url) ||
      undefined,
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
 * Installed Nexus apps with their app-owned agents.
 *
 * - `anx.oauth2.grants.list` is the installed-app rail and carries the app
 *   branding (name, logo, homepage) the block renders.
 * - Agents come from the org list UNION `list-public`, deduped by id (a private
 *   app agent is only visible to its owner; a global public one only through
 *   `list-public`).
 * - `app-installs.list` is advisory: it tells us which of the caller's agents
 *   have the app enabled, and a failure there must not hide the app list.
 */
export const appsWidget: HomeWidgetDefinition<HomeAppItem[]> = {
  id: 'apps',
  titleKey: 'home.apps.title',
  order: 20,
  refreshOn: ['app-install', 'app-grant', 'agent'],
  async load(ctx): Promise<HomeWidgetLoadResult<HomeAppItem[]>> {
    const grants = unwrapCommandResult(
      await ctx.command.send('anx.oauth2.grants.list', {
        status: 'active',
        limit: 100,
      }),
    );

    const [orgAgents, publicAgents, installs] = await Promise.all([
      settle(() =>
        ctx.command
          .send('anx.ai-agents.virtual-employees.list', {})
          .then(unwrapCommandResult),
      ),
      settle(() =>
        ctx.command
          .send('anx.ai-agents.virtual-employees.list-public', {})
          .then(unwrapCommandResult),
      ),
      settle(() =>
        ctx.command
          .send('anx.ai-agents.app-installs.list', {})
          .then(unwrapCommandResult),
      ),
    ]);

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

    const seen = new Set<string>();
    const apps: HomeAppItem[] = [];
    for (const raw of listFrom(grants, 'items', 'grants')) {
      const base = appOf(raw);
      if (!base || seen.has(base.clientId)) continue;
      seen.add(base.clientId);
      const agents = Array.from(agentsById.values())
        .filter((agent) => agent.oauthClientId === base.clientId)
        .map(({ oauthClientId: _drop, ...agent }) => agent);
      apps.push({
        ...base,
        agents,
        installedOnAgentIds: installsByApp.get(base.clientId) ?? [],
      });
    }

    // App logos are region-relative paths (`/public-files/...`). Absolutize them
    // (or resolve a legacy file id) so the browser can cache the image normally;
    // a bare path against the app origin is what renders as a broken placeholder.
    const withLogos = await Promise.all(
      apps.map(async (app) => ({
        ...app,
        logoUrl: await resolveLogoUrl(app.logoUrl, {
          baseUrl: ctx.publicFilesBaseUrl,
          command: ctx.command,
        }),
      })),
    );

    return withLogos.length
      ? {
          status: 'ok',
          data: withLogos,
          partial: !orgAgents.ok || !publicAgents.ok || !installs.ok,
        }
      : { status: 'empty', data: [] };
  },
};
