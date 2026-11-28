import type { ChatContact } from '@nexus/chat-core';

/**
 * Contact grouping for the "Message agent" / "Direct message" pickers.
 *
 * Mirrors the portal's `utils/messageAgentPicker.js`: the agent picker groups
 * own vs org agents plus own vs operator assets, the DM picker is one flat list
 * of people. Pure so it can be unit-tested without a DOM.
 */

export type PickerMode = 'agent' | 'dm';
export type AgentPickerTab = 'general' | 'assets' | 'apps';

/**
 * One installed Nexus app in the agent picker's "Apps" tab, with the app's
 * agents that the viewer can talk to.
 */
export type PickerApp = {
  clientId: string;
  label: string;
  agents: ChatContact[];
};

export type PickerGroup = {
  id: string;
  label: string | null;
  contacts: ChatContact[];
};

/** Agent owned by an organisation (portal `isOrgAgentContact`). */
export function isOrgAgentContact(contact: Pick<ChatContact, 'type' | 'scope' | 'orgId'>): boolean {
  if (!contact || contact.type !== 'agent') return false;
  if (contact.scope === 'org' || contact.orgId) return true;
  return false;
}

/** Contacts the picker is allowed to offer for a mode. */
export function pickerPool(contacts: ChatContact[], mode: PickerMode): ChatContact[] {
  const rows = Array.isArray(contacts) ? contacts.filter(Boolean) : [];
  if (mode === 'agent') return rows.filter((c) => c.type === 'agent' || c.type === 'asset_agent');
  return rows.filter((c) => c.type === 'user');
}

/** Case-insensitive name search; a blank query keeps every contact. */
export function filterPickerContacts(contacts: ChatContact[], query: string): ChatContact[] {
  const q = query.trim().toLowerCase();
  if (!q) return contacts;
  return contacts.filter((c) => String(c.name || '').toLowerCase().includes(q));
}

function present(groups: PickerGroup[]): PickerGroup[] {
  return groups.filter((group) => group.contacts.length);
}

/**
 * Grouped picker rows. The DM mode is a single unlabeled list; the agent mode
 * splits own/org agents and own/operator assets, with the Assets tab narrowing
 * to talkable assets only.
 */
export function pickerGroups(
  contacts: ChatContact[],
  mode: PickerMode,
  tab: AgentPickerTab = 'general',
): PickerGroup[] {
  if (mode !== 'agent') {
    return [{ id: 'people', label: null, contacts }];
  }
  const agents = contacts.filter((c) => c.type === 'agent');
  const assets = contacts.filter((c) => c.type === 'asset_agent');
  const ownAgents = agents.filter((c) => !isOrgAgentContact(c));
  const orgAgents = agents.filter((c) => isOrgAgentContact(c));
  const ownAssets = assets.filter((c) => c.relation !== 'operator');
  const otherAssets = assets.filter((c) => c.relation === 'operator');
  if (tab === 'assets') {
    return present([
      { id: 'own_assets', label: 'Own assets', contacts: ownAssets },
      { id: 'other_assets', label: 'Other assets', contacts: otherAssets },
    ]);
  }
  return present([
    { id: 'own_agents', label: 'Own agents', contacts: ownAgents },
    { id: 'org_agents', label: 'Org agents', contacts: orgAgents },
    { id: 'own_assets', label: 'Own assets', contacts: ownAssets },
    { id: 'other_assets', label: 'Other assets', contacts: otherAssets },
  ]);
}

/**
 * Deduplicate a contact list by id, keeping the first occurrence (the live
 * directory wins over a cached row).
 */
export function dedupePickerContacts(rows: ChatContact[]): ChatContact[] {
  const seen = new Set<string>();
  const out: ChatContact[] = [];
  for (const row of rows) {
    const id = String(row?.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(row);
  }
  return out;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Every id a chat contact can be addressed by, for matching an app install target. */
function contactIdCandidates(contact: ChatContact): string[] {
  const ids = new Set<string>();
  for (const value of [contact.id, contact.virtualEmployeeId, contact.agentId, contact.assetId]) {
    const id = str(value);
    if (id) ids.add(id);
  }
  for (const alias of contact.aliases || []) {
    const id = str(alias);
    if (id) ids.add(id);
  }
  return Array.from(ids);
}

/**
 * Build the "Apps" tab: the viewer's installed apps with the agents that have
 * each app installed, so the user can start a chat from the app context.
 *
 * `grants` are raw `anx.oauth2[.org].grants.list` rows (`clientId`,
 * `clientName`); `installs` are `anx.ai-agents.app-installs.list` rows
 * (`oauthClientId`, `enabled`, `target.veId`). An app referenced by an install
 * but missing from the grants still appears (labelled by its client id) so a
 * partially-loaded grant list never hides a usable app.
 *
 * Openers put apps with agents first; the rest keep a stable label order.
 */
export function assemblePickerApps(input: {
  grants: Array<Record<string, unknown>>;
  installs: Array<Record<string, unknown>>;
  contacts: ChatContact[];
}): PickerApp[] {
  const labels = new Map<string, string>();
  for (const row of input.grants) {
    const clientId = str(row?.clientId);
    if (!clientId) continue;
    const label = str(row.clientName) || clientId;
    if (!labels.has(clientId)) labels.set(clientId, label);
  }

  // Agent lookups by every id a chat contact can carry.
  const byId = new Map<string, ChatContact>();
  for (const contact of input.contacts) {
    if (contact.type !== 'agent' && contact.type !== 'asset_agent') continue;
    for (const id of contactIdCandidates(contact)) {
      if (!byId.has(id)) byId.set(id, contact);
    }
  }

  const agentsByApp = new Map<string, ChatContact[]>();
  const seen = new Map<string, Set<string>>();
  for (const row of input.installs) {
    if (row?.enabled === false) continue;
    const clientId = str(row?.oauthClientId);
    if (!clientId) continue;
    const target = row.target && typeof row.target === 'object'
      ? (row.target as Record<string, unknown>)
      : {};
    const veId = str(target.veId);
    if (!veId) continue;
    const contact = byId.get(veId);
    if (!contact) continue;
    let list = agentsByApp.get(clientId);
    if (!list) {
      list = [];
      agentsByApp.set(clientId, list);
      seen.set(clientId, new Set());
    }
    const key = String(contact.id || '').trim();
    if (!key || seen.get(clientId)!.has(key)) continue;
    seen.get(clientId)!.add(key);
    list.push(contact);
  }

  const apps: PickerApp[] = [];
  const clientIds = new Set<string>([...labels.keys(), ...agentsByApp.keys()]);
  for (const clientId of clientIds) {
    apps.push({
      clientId,
      label: labels.get(clientId) || clientId,
      agents: agentsByApp.get(clientId) || [],
    });
  }
  apps.sort((a, b) => {
    if (Boolean(a.agents.length) !== Boolean(b.agents.length)) {
      return a.agents.length ? -1 : 1;
    }
    return a.label.localeCompare(b.label);
  });
  return apps;
}

/** Picker groups for the "Apps" tab: one group per app (apps with agents first). */
export function appPickerGroups(apps: PickerApp[]): PickerGroup[] {
  return apps
    .filter((app) => app.agents.length > 0)
    .map((app) => ({ id: `app:${app.clientId}`, label: app.label, contacts: app.agents }));
}

/** Human age of a cached conversation ("just now", "5m ago", "3h ago", "2d ago"). */
export function formatPickerAge(updatedAt: number, nowMs = Date.now()): string {
  const delta = Math.max(0, nowMs - (Number.isFinite(updatedAt) ? updatedAt : nowMs));
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}
