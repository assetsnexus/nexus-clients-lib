import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  ConversationInbox,
  latestRowForAppAgent,
  type AppAgentHighlight,
} from './ConversationInbox.js';
import type { InboxRow } from '../inbox/inboxRows.js';

// The optional character-kit peer is not installed for this package's unit tests.
vi.mock('@nexus/character-kit/asset-cache', () => ({
  fetchCachedPictureObjectUrl: async () => null,
  shouldPersistAssetUrl: () => false,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function row(overrides: Partial<InboxRow> = {}): InboxRow {
  return {
    id: 'row-1',
    identityKey: 'id-1',
    identityLabel: 'Private',
    identityLogo: null,
    ownerAttribution: null,
    orgId: null,
    identityOrgId: null,
    conversationId: 'conv-1',
    roomId: null,
    contactId: null,
    virtualEmployeeId: 've-dryad',
    agentId: 'agent-dryad',
    title: 'A Dryiad',
    summary: '',
    messageCount: 1,
    avatarUrl: null,
    avatarName: 'A Dryiad',
    agentName: 'A Dryiad',
    kind: 'agent',
    scope: 'private',
    unreadCount: 0,
    updatedAt: 1000,
    pinned: false,
    streaming: false,
    activeSubAgentCount: 0,
    subagentCount: 0,
    backgroundSubAgentCompleted: false,
    parentConversationId: null,
    conversationRole: 'primary',
    contactStatus: 'available',
    assetPresence: null,
    lastModelId: null,
    lastPreferredHostingType: null,
    lastReasoningEffort: null,
    ...overrides,
  };
}

function renderInbox(props: {
  rows: InboxRow[];
  appAgents?: AppAgentHighlight[];
  onOpenAppAgent?: (agent: AppAgentHighlight, latest: InboxRow | null) => void;
}): void {
  act(() =>
    root.render(
      <ConversationInbox
        identities={[]}
        hiddenKeys={[]}
        rows={props.rows}
        loading={false}
        error={null}
        activeRowId={null}
        onToggleIdentity={() => {}}
        onOpen={() => {}}
        onRetry={() => {}}
        appAgents={props.appAgents}
        onOpenAppAgent={props.onOpenAppAgent}
      />,
    ),
  );
}

describe('ConversationInbox app agents', () => {
  it('picks the latest row for an app agent by VE id or agent id', () => {
    const rows = [
      row({ id: 'a', conversationId: 'c-old', updatedAt: 100 }),
      row({ id: 'b', conversationId: 'c-new', updatedAt: 200 }),
      row({
        id: 'c',
        conversationId: 'c-other',
        virtualEmployeeId: 've-other',
        agentId: 'agent-other',
        updatedAt: 300,
      }),
    ];
    expect(latestRowForAppAgent(rows, { virtualEmployeeId: 've-dryad' })?.conversationId).toBe('c-new');
    expect(
      latestRowForAppAgent(rows, { virtualEmployeeId: 've-missing', agentId: 'agent-dryad' })
        ?.conversationId,
    ).toBe('c-new');
    expect(latestRowForAppAgent(rows, { virtualEmployeeId: 've-none' })).toBeNull();
  });

  it('renders the app agents section and opens the latest thread', () => {
    const onOpenAppAgent = vi.fn();
    const appAgents: AppAgentHighlight[] = [
      { virtualEmployeeId: 've-dryad', displayName: 'A Dryiad' },
    ];
    renderInbox({ rows: [row()], appAgents, onOpenAppAgent });

    const section = container.querySelector('.nexus-chat__app-agents');
    expect(section).not.toBeNull();
    expect(section?.textContent).toContain("App's agents");
    expect(section?.textContent).toContain('A Dryiad');
    expect(section?.textContent).toContain('Open latest');

    const button = section?.querySelector('.nexus-chat__app-agent-row') as HTMLButtonElement;
    act(() => button.click());
    expect(onOpenAppAgent).toHaveBeenCalledWith(
      appAgents[0],
      expect.objectContaining({ conversationId: 'conv-1' }),
    );
  });

  it('shows Start chat when the app agent has no thread yet', () => {
    const appAgents: AppAgentHighlight[] = [
      { virtualEmployeeId: 've-new', displayName: 'New Agent' },
    ];
    renderInbox({ rows: [], appAgents });

    const section = container.querySelector('.nexus-chat__app-agents');
    expect(section?.textContent).toContain('New Agent');
    expect(section?.textContent).toContain('Start chat');
  });

  it('renders no section when the app passes no agents', () => {
    renderInbox({ rows: [row()] });
    expect(container.querySelector('.nexus-chat__app-agents')).toBeNull();
  });
});
