/**
 * Loader for the agent picker's "Apps" tab.
 *
 * Combines three region reads, all best-effort so a missing permission never
 * breaks the picker:
 *  - `anx.oauth2.grants.list` / `anx.oauth2.org.grants.list` → installed apps
 *    (the OAuth2 grants, i.e. apps connected with Login with ANX);
 *  - `anx.ai-agents.app-installs.list` → which of the caller's agents have an
 *    app installed;
 *  - the live chat contact list, used to resolve an install's `target.veId`
 *    into a talkable agent row.
 *
 * The pure projection lives in `assemblePickerApps` so it is unit-testable.
 */

import type { ChatContact } from '@nexus/chat-core';
import { assemblePickerApps, type PickerApp } from './pickerContacts.js';

export type PickerAppClient = {
  send: (
    command: string,
    payload?: Record<string, unknown>,
  ) => Promise<unknown>;
};

type SendResult = {
  ok?: boolean;
  data?: unknown;
  responseObject?: unknown;
};

function rowsFrom(result: unknown, keys: string[]): Array<Record<string, unknown>> {
  if (!result || typeof result !== 'object') return [];
  const r = result as SendResult & Record<string, unknown>;
  if (r.ok === false) return [];
  const data =
    r.data && typeof r.data === 'object'
      ? (r.data as Record<string, unknown>)
      : r.responseObject && typeof r.responseObject === 'object'
        ? (r.responseObject as Record<string, unknown>)
        : r;
  for (const key of keys) {
    const value = (data as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      return value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object');
    }
  }
  return [];
}

/**
 * Fetch the installed apps + their agents for the picker's Apps tab.
 *
 * Every read is wrapped so a denied/absent command contributes nothing rather
 * than failing the whole tab.
 */
export async function loadPickerApps(
  client: PickerAppClient,
  contacts: ChatContact[],
): Promise<PickerApp[]> {
  const safe = (command: string, payload: Record<string, unknown>) =>
    client.send(command, payload).catch(() => null);
  const [selfGrants, orgGrants, installs] = await Promise.all([
    safe('anx.oauth2.grants.list', { limit: 100 }),
    safe('anx.oauth2.org.grants.list', { limit: 100 }),
    safe('anx.ai-agents.app-installs.list', {}),
  ]);
  return assemblePickerApps({
    grants: [...rowsFrom(selfGrants, ['items', 'grants']), ...rowsFrom(orgGrants, ['items', 'grants'])],
    installs: rowsFrom(installs, ['installs']),
    contacts,
  });
}
