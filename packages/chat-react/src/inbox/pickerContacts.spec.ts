import { describe, expect, it } from 'vitest';
import type { ChatContact } from '@nexus/chat-core';
import {
  appPickerGroups,
  assemblePickerApps,
  dedupePickerContacts,
  filterPickerContacts,
  formatPickerAge,
  isOrgAgentContact,
  pickerGroups,
  pickerPool,
} from './pickerContacts.js';

const contact = (over: Partial<ChatContact> & { id: string }): ChatContact =>
  ({ name: over.id, type: 'agent', ...over }) as ChatContact;

const ownAgent = contact({ id: 'a-own', name: 'Veyla', type: 'agent' });
const orgAgent = contact({ id: 'a-org', name: 'Blue Axion', type: 'agent', orgId: 'org-1' });
const ownAsset = contact({ id: 'as-own', name: 'Printer', type: 'asset_agent', relation: 'owner' });
const otherAsset = contact({ id: 'as-op', name: 'Shared printer', type: 'asset_agent', relation: 'operator' });
const person = contact({ id: 'u-1', name: 'Ada Lovelace', type: 'user' });

describe('picker contacts', () => {
  it('classifies an org agent from scope or orgId', () => {
    expect(isOrgAgentContact(orgAgent)).toBe(true);
    expect(isOrgAgentContact(contact({ id: 'a', scope: 'org' }))).toBe(true);
    expect(isOrgAgentContact(ownAgent)).toBe(false);
    // Only agents: an asset with an org is still not an "org agent".
    expect(isOrgAgentContact({ ...ownAsset, orgId: 'org-1' })).toBe(false);
  });

  it("keeps the caller's own user-scoped agent (orgId:null) in the own-agents group", () => {
    // A `scope:'user', orgId:null` agent listed while acting in an org is
    // personal, so it belongs with "Own agents" — not "Org agents" — and it is
    // never dropped from the picker pool.
    const selene = contact({ id: 'a-selene', name: 'Selene', type: 'agent', scope: 'user', orgId: null });
    expect(isOrgAgentContact(selene)).toBe(false);
    const groups = pickerGroups([ownAgent, selene, orgAgent], 'agent');
    expect(groups.find((g) => g.id === 'own_agents')!.contacts.map((c) => c.id)).toEqual(['a-own', 'a-selene']);
    expect(groups.find((g) => g.id === 'org_agents')!.contacts.map((c) => c.id)).toEqual(['a-org']);
  });

  it('offers agents + assets for agent mode and people for dm mode', () => {
    const all = [ownAgent, orgAgent, ownAsset, otherAsset, person];
    expect(pickerPool(all, 'agent').map((c) => c.id)).toEqual(['a-own', 'a-org', 'as-own', 'as-op']);
    expect(pickerPool(all, 'dm').map((c) => c.id)).toEqual(['u-1']);
  });

  it('filters case-insensitively by name and keeps everything on a blank query', () => {
    const all = [ownAgent, person];
    expect(filterPickerContacts(all, '')).toHaveLength(2);
    expect(filterPickerContacts(all, 'ADA').map((c) => c.id)).toEqual(['u-1']);
    expect(filterPickerContacts(all, '  veyla  ').map((c) => c.id)).toEqual(['a-own']);
    expect(filterPickerContacts(all, 'nothing')).toEqual([]);
  });

  it('groups agent mode into own/org agents and own/other assets', () => {
    const groups = pickerGroups([ownAgent, orgAgent, ownAsset, otherAsset], 'agent');
    expect(groups.map((g) => g.id)).toEqual(['own_agents', 'org_agents', 'own_assets', 'other_assets']);
    expect(groups.map((g) => g.label)).toEqual(['Own agents', 'Org agents', 'Own assets', 'Other assets']);
    expect(groups[0].contacts.map((c) => c.id)).toEqual(['a-own']);
    expect(groups[3].contacts.map((c) => c.id)).toEqual(['as-op']);
  });

  it('narrows the assets tab to talkable assets only', () => {
    const groups = pickerGroups([ownAgent, orgAgent, ownAsset, otherAsset], 'agent', 'assets');
    expect(groups.map((g) => g.id)).toEqual(['own_assets', 'other_assets']);
    expect(groups.flatMap((g) => g.contacts.map((c) => c.id))).toEqual(['as-own', 'as-op']);
  });

  it('drops empty groups and keeps one unlabeled list for dm mode', () => {
    expect(pickerGroups([ownAgent], 'agent').map((g) => g.id)).toEqual(['own_agents']);
    const dm = pickerGroups([person], 'dm');
    expect(dm).toHaveLength(1);
    expect(dm[0]).toMatchObject({ id: 'people', label: null });
    expect(dm[0].contacts.map((c) => c.id)).toEqual(['u-1']);
  });

  it('dedupes by id, keeping the first occurrence', () => {
    const first = contact({ id: 'dup', name: 'First' });
    const second = contact({ id: 'dup', name: 'Second' });
    expect(dedupePickerContacts([first, second]).map((c) => c.name)).toEqual(['First']);
    // Rows without an id are dropped rather than becoming a keyless entry.
    expect(dedupePickerContacts([contact({ id: '' }), person]).map((c) => c.id)).toEqual(['u-1']);
  });
});

describe('picker apps', () => {
  const agent = (id: string, name: string, veId: string): ChatContact =>
    contact({ id, name, type: 'agent', virtualEmployeeId: veId });

  const xcampAgent = agent('c-xcamp', 'Xcamp helper', 've-xcamp');
  const otherAgent = agent('c-other', 'Rune', 've-rune');

  const grants = [
    { clientId: 'app-xcamp', clientName: 'Xcamp' },
    { clientId: 'app-other', clientName: 'Other App' },
    { clientId: 'app-empty', clientName: 'Empty App' },
  ];
  const installs = [
    { oauthClientId: 'app-xcamp', enabled: true, target: { kind: 've', veId: 've-xcamp' } },
    { oauthClientId: 'app-other', enabled: true, target: { kind: 've', veId: 've-rune' } },
    // Disabled installs do not surface an agent.
    { oauthClientId: 'app-empty', enabled: false, target: { kind: 've', veId: 've-rune' } },
  ];

  it('groups installed apps with their agents, apps with agents first', () => {
    const apps = assemblePickerApps({ grants, installs, contacts: [xcampAgent, otherAgent] });
    expect(apps.map((a) => a.clientId)).toEqual(['app-other', 'app-xcamp', 'app-empty']);
    expect(apps.find((a) => a.clientId === 'app-xcamp')?.agents.map((c) => c.id)).toEqual([
      'c-xcamp',
    ]);
    expect(apps.find((a) => a.clientId === 'app-empty')?.agents).toEqual([]);
  });

  it('matches an install target against any id the contact carries', () => {
    // Contact addressed by agentId rather than virtualEmployeeId still matches.
    const byAgentId = contact({ id: 'c-agentid', name: 'By agent id', type: 'agent', agentId: 've-xcamp' });
    const apps = assemblePickerApps({
      grants: [{ clientId: 'app-xcamp', clientName: 'Xcamp' }],
      installs,
      contacts: [byAgentId],
    });
    expect(apps[0].agents.map((c) => c.id)).toEqual(['c-agentid']);
  });

  it('keeps an app referenced by an install but missing from the grants', () => {
    const apps = assemblePickerApps({
      grants: [],
      installs: [{ oauthClientId: 'app-unknown', enabled: true, target: { veId: 've-xcamp' } }],
      contacts: [xcampAgent],
    });
    expect(apps).toEqual([
      { clientId: 'app-unknown', label: 'app-unknown', agents: [xcampAgent] },
    ]);
  });

  it('appPickerGroups drops apps without agents and labels each group', () => {
    const apps = assemblePickerApps({ grants, installs, contacts: [xcampAgent, otherAgent] });
    const groups = appPickerGroups(apps);
    expect(groups.map((g) => g.label)).toEqual(['Other App', 'Xcamp']);
    expect(groups.every((g) => g.contacts.length > 0)).toBe(true);
  });
});

describe('formatPickerAge', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const ago = (ms: number) => formatPickerAge(now - ms, now);

  it('renders a human age across the ranges', () => {
    expect(ago(10_000)).toBe('just now');
    expect(ago(5 * 60_000)).toBe('5m ago');
    expect(ago(3 * 3_600_000)).toBe('3h ago');
    expect(ago(2 * 86_400_000)).toBe('2d ago');
    expect(ago(14 * 86_400_000)).toBe('2w ago');
    expect(ago(90 * 86_400_000)).toBe('3mo ago');
    expect(ago(2 * 365 * 86_400_000)).toBe('2y ago');
  });
});
