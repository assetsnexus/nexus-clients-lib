export type ChatTransport = 'direct' | 'bff';
export type AgentSource = 'nexus' | 'app' | 'raw_models' | 'both';

export type ChatFeatures = {
  contacts: boolean;
  groups: boolean;
  aiGroups: boolean;
  userDatabases: boolean;
  modelPicker: boolean;
  /**
   * The dictation (hold-to-talk) control in the composer. `false` removes it,
   * for an app that does not want audio capture in its surface.
   */
  dictation: boolean;
  modelPricing: boolean;
  publicEdgeBadges: boolean;
  agentContextDetails: boolean;
  agentApprovals: boolean;
  encryptionModes: boolean;
  spendLimits: boolean;
  calls: boolean;
  /**
   * The voice surface (live call + transcript + avatar). `false` removes the
   * voice layout entirely; a Nexus app that only wants text chat sets this off.
   */
  voice: boolean;
  /** Text-to-speech (auto-voice toggle + manual Speak button). */
  tts: boolean;
  /** Speech-to-text (dictation / live STT). `dictation` remains the legacy alias. */
  stt: boolean;
  /** 3D companion avatar (VRM). `false` renders the transcript without a rig. */
  companionVrm: boolean;
  adminPanels: boolean;
};

/** Intentionally NOT part of ChatFeatures — AI disclosure cannot be disabled. */
export const AI_DISCLOSURE_REQUIRED = true as const;
export const CONTACT_BANNED_CODE = 'CONTACT_BANNED' as const;

export const DEFAULT_FEATURES: ChatFeatures = {
  contacts: true,
  groups: true,
  aiGroups: true,
  userDatabases: true,
  modelPicker: true,
  dictation: true,
  modelPricing: true,
  publicEdgeBadges: true,
  agentContextDetails: true,
  agentApprovals: true,
  encryptionModes: true,
  spendLimits: true,
  calls: true,
  voice: true,
  tts: true,
  stt: true,
  companionVrm: true,
  adminPanels: false,
};

/** Access a client tool needs. `read` runs directly; `write` pauses for approval in Plan. */
export type ChatClientToolAccess = 'read' | 'write';

export type ChatToolDescriptor = {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  /**
   * Declared access for a client tool. Defaults to `write` (the safe default):
   * in Plan mode a `write` tool pauses for one-click approval, a `read` one runs
   * directly. UI-only — it never unlocks a region command.
   */
  access?: ChatClientToolAccess;
  /**
   * How the tool reaches the model:
   * - `pinned` (default): joins `browserFunctionCalls` every send, so the model
   *   always sees it.
   * - `discoverable`: only its compact index entry is sent; the model finds it via
   *   `search_anx_commands` and the SDK answers `bind_client_tool` with the full
   *   schema on demand.
   */
  availability?: 'pinned' | 'discoverable';
  /**
   * Concept slugs a host linked to this tool (optional). Discoverable-only:
   * they ride in the compact `clientToolIndex` entry so discovery can match the
   * conversation's pinned concepts; the server normalises and caches them.
   */
  conceptSlugs?: string[];
};

export type IoDescriptor =
  | {
      kind: 'inline';
      mimeType: string;
      dataBase64: string;
      byteLength: number;
      filename?: string;
    }
  | {
      kind: 'bucket';
      bucketId: string;
      path: string;
      mimeType?: string;
      filename?: string;
    }
  | {
      kind: 'entity';
      entityType: 'conversation_attachment' | 'knowledge_artifact' | string;
      ref: string;
      mimeType?: string;
      filename?: string;
      /** Client-only blob/object URL for the sent bubble. Stripped before the command. */
      previewUrl?: string;
      thumbnailUrl?: string;
      url?: string;
      downloadUrl?: string;
    };

export type ChatContextSnapshot = {
  /** Post-trim size of the last real dispatch (the donut/gauge numerator). */
  dispatchedTokens?: number | null;
  /** Full live (non-compacted) message set size. */
  totalTokens?: number | null;
  /** Real input budget for one provider call (legacy trim target). */
  dispatchBudgetTokens?: number | null;
  /** The selected model's real context window. */
  maxContextTokens?: number | null;
  /** Recently reclaimed by compaction. */
  reclaimableTokens?: number | null;
  /** Provider prompt-cache hit ratio of the last turn (`tokensCachedInput / contextTokens`). */
  cacheHitRate?: number | null;
  /** Input tokens billed across every tool round of the last turn. */
  lastTurnInputTokens?: number | null;
  /** Provider calls the last turn took (1 = no tool use). */
  lastTurnRounds?: number | null;
  categories?: Array<{ category?: string; tokens?: number; pct?: number }>;
  measured?: boolean;
  measuredAt?: string | null;
};

export type ChatUsageSnapshot = {
  tokensUsed?: number;
  maxContextTokens?: number;
  /**
   * Prompt-cache hit ratio of the last turn (0–1). Kept alongside
   * `contextSnapshot.cacheHitRate` so chrome can read it without narrowing the
   * snapshot.
   */
  cacheHitRate?: number;
  costCents?: number;
  creditsCents?: number;
  /** Money minor units for UI when not prepaid platform credits. */
  displayCostMinor?: number;
  /** ISO 4217 currency for displayCostMinor / money formatting. */
  displayCurrency?: string;
  /** Local / region billing mode (credits | byok | free | admin_waived | …). */
  billingMode?: string;
  /** Platform prepaid credits actually charged (0 on BYOK). */
  creditsChargedCents?: number;
  contextSnapshot?: ChatContextSnapshot;
  /** Asset chat: who the usage event billed. */
  subscriberType?: string;
  /** Asset chat: `edge` (local) or `twin` (registry inference). */
  side?: string;
  /** Display name of the hosting registry when `side` is `twin`. */
  registryName?: string;
};

export type ChatSpendLimitsState = {
  dailyCents?: number | null;
  weeklyCents?: number | null;
  monthlyCents?: number | null;
  reached?: boolean;
  scope?: string | null;
};

export type ChatThrottleState = {
  retryAfterMs?: number;
  remainingMs?: number;
  lockedUntil?: string | null;
  reason?: string | null;
};

export type ChatCreditsState = {
  availableCents?: number | null;
  usedCents?: number | null;
  billingMode?: 'credits' | 'free' | 'admin_waived' | string | null;
  /** When set, usedCents/availableCents are money minor units in this currency. */
  displayCurrency?: string | null;
};

/** Stable billing / quota issue shown by portal BillingIssueWidget. */
export type ChatBillingIssueCode =
  | 'INSUFFICIENT_CREDITS'
  | 'SUBSCRIPTION_INACTIVE'
  | 'SPENDING_LIMIT'
  | 'AGENT_USAGE_LIMIT'
  | 'CREDIT_DISPATCH_SUSPENDED';

export type ChatBillingIssueState = {
  code: ChatBillingIssueCode;
  message?: string | null;
  at?: string | null;
};

export type ChatRoomSummary = {
  id: string;
  title: string;
  /** Custom room name when set; empty/unnamed rooms leave this null. */
  name?: string | null;
  type?: 'dm' | 'group' | string;
  participantCount?: number;
  participantNames?: string[];
  unreadCount?: number;
  /** ISO time of the last room message (createdAt when empty). */
  lastActivityAt?: string | null;
  /** Asset ids of `asset_agent` participants. */
  assetIds?: string[];
  assetAgents?: Array<{ assetId: string; assetAgentKey: string | null }>;
  purpose?: 'conversation' | 'room';
  sceneLink?: {
    kind: 'cluster';
    clusterId: string;
    active?: boolean;
    rails?: string[];
  } | null;
};

/** Per-turn model selection for anx.communicate.message.send. */
export type ChatModelOverride = {
  /** Catalog id or `static:<registryKey>` (resolved via ensureDbModelId). */
  modelId: string;
  externalModelId?: string;
  preferredHostingType?:
    | 'public_cloud'
    | 'managed_cloud'
    | 'private_cloud'
    | 'edge_processing';
  /** Picker catalog hint so IV is not skipped when sidecar I/O types are empty. */
  visionSupported?: boolean;
};

export type ChatRoomLeaveAction = 'leave' | 'archive' | 'transfer_and_leave';

export type ChatRoomParticipantAiConfig = {
  modelId?: string | null;
  responseMode?: 'mention_only' | 'always' | null;
  compactBeforeReply?: boolean;
};

export type ChatRoomParticipant = {
  type: 'user' | 'agent' | 'virtual_agent' | string;
  id: string;
  role?: string | null;
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  /** Per-agent orchestration overrides from `orchestration.aiParticipants`. */
  aiConfig?: ChatRoomParticipantAiConfig | null;
};

export type ChatRoomOrchestration = {
  defaultAiResponseMode?: 'mention_only' | 'always' | string | null;
  maxAgentTurnsLimit?: number | null;
  maxAiOnlyChainLength?: number | null;
  maxAutoBurstCreditsCents?: number | null;
  autoChatStyle?: 'efficient' | 'story' | 'mixed' | string | null;
  roomRules?: string[] | null;
  mentionInfoBubbleDismissed?: boolean | null;
  aiParticipants?: Array<{
    participantType?: string;
    participantId?: string;
    type?: string;
    id?: string;
    modelId?: string | null;
    responseMode?: 'mention_only' | 'always' | null;
    compactBeforeReply?: boolean;
  }> | null;
};

export type ChatRoomDetail = {
  id: string;
  title: string;
  type?: string;
  ownerUserId?: string | null;
  viewerUserId?: string | null;
  viewerIsOwner?: boolean;
  viewerIsModerator?: boolean;
  viewerCanManage?: boolean;
  participants: ChatRoomParticipant[];
  encryptionMode?: string | null;
  /** Disappearing-message TTL (seconds); null = retain indefinitely. */
  messageTtlSeconds?: number | null;
  orchestration?: ChatRoomOrchestration | null;
};

export type ChatRoomPresence = {
  roomId: string;
  participantId: string;
  status: 'online' | 'offline' | 'typing' | 'unknown';
  updatedAt?: string;
};

export type ChatVoiceCallStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'paused'
  | 'active'
  | 'waiting_inbound'
  | 'ringing'
  | 'ended'
  | 'error';

export type ChatVoiceDialInInfo = {
  phoneE164?: string | null;
  phoneDisplay?: string | null;
  accessCode?: string | null;
  channelId?: string | null;
  resolvedPricing?: Record<string, unknown> | null;
};

export type ChatVoiceCallSession = {
  agentId: string;
  callSid: string;
  conversationId?: string | null;
  mode?: 'browser' | 'inbound' | 'outbound';
  status?: ChatVoiceCallStatus;
  muted?: boolean;
  paused?: boolean;
  elapsedSec?: number;
  errorMessage?: string | null;
  answerSdp?: string | null;
  realtime?: Record<string, unknown> | null;
  dialIn?: ChatVoiceDialInInfo | null;
  toMasked?: string | null;
  /**
   * Part D item 29 — the running group room the call was started from, when
   * the host supplied one. Members of that room read the live transcript and
   * see the call controls.
   */
  roomId?: string | null;
  /** True when a chat surface is attached to this call (item 23/24). */
  chatVisible?: boolean;
  /** Epoch-ms when the call went live, for the banner clock. */
  startedAtMs?: number | null;
  /** Human who owns an inbound PSTN call, when known. */
  ownerUserId?: string | null;
  /** Participants the room can see on the call controls. */
  participants?: Array<{ id: string; label: string; kind: 'human' | 'agent' | 'support' }>;
};

export type ChatSendOutcomeCode =
  | 'ok'
  | 'client_preflight'
  | 'command_error'
  | 'stream_init'
  | 'exception';

export type ChatWakeSurfaceStateSnapshot = {
  state: 'off' | 'wake_listening' | 'opening' | 'active' | 'unavailable' | 'suspended';
  listening: boolean;
  micActive: boolean;
  optedIn: boolean;
  phrase: string | null;
  message: string | null;
  surface: string;
};

export type ChatHooks = {
  onScaRequired?: (info: { authRequestId: string | null; command: string }) => void;
  onDataAccessApproval?: (info: unknown) => void;
  onPermissionElevationRequired?: (info: {
    elevationId?: string | null;
    pack?: string | null;
    command?: string | null;
    commandNames?: string[];
    callId?: string | null;
    resourceRef?: Record<string, unknown> | null;
    reason?: string | null;
    requiredOnboardingType?: string | null;
    onboardingSatisfied?: boolean;
    /** Present when a subagent (not the parent turn) requested elevation. */
    runId?: string | null;
    subAgentRunId?: string | null;
    linkedConversationId?: string | null;
    parentConversationId?: string | null;
  }) => void;
  /**
   * The idle sub-agent observer saw a new parent generation start (e.g. the
   * follow-up turn after a background sub-agent settled). Hosts route this to
   * their live-attach path; without the hook the controller attaches itself.
   */
  onObservedGenerationStart?: (info: { conversationId: string }) => void;
  onToolCall?: (name: string, args: unknown) => void;
  onToolApprovalRequired?: (run: {
    callId: string;
    tool: string;
    approvalId?: string | null;
    conversationId?: string | null;
  }) => void;
  /**
   * Portal/page client tool: model called an injected `anx.page.*` (or mapped) schema.
   * Host must execute and call `resumeClientTool({ callId, result })`.
   */
  onClientToolRequest?: (req: {
    callId: string;
    name: string;
    arguments: Record<string, unknown>;
    conversationId: string | null;
  }) => void | Promise<void>;
  /**
   * An approved `request_mode_switch` resumed the turn under a new mode. The host
   * updates its mode chip + shared `useModeTransition` from this (never by
   * re-dispatching `set-chat-mode` — the switch already happened server-side).
   */
  onModeChanged?: (event: import('./mode-transition.js').ChatModeChangedEvent) => void;
  /**
   * The turn paused on a one-click card the host must render: `approval` (a
   * forced Plan-mode write), `mode_switch` (a `request_mode_switch` proposal), or
   * `client_tool` (page tool). Resume the matching rail via the controller.
   */
  onPendingPause?: (card: import('./tools/pending-pause.js').PendingPauseCard) => void;
  onStreamState?: (state: string) => void;
  onUsage?: (usage: ChatUsageSnapshot) => void;
  /** Server-side slash command, e.g. `/model` switching the picker. */
  onChatCommand?: (command: { name?: string; modelId?: string; hostingType?: string | null }) => void;
  /** Fired once per `sendMessage` attempt with the terminal outcome code. */
  onSendOutcome?: (code: ChatSendOutcomeCode) => void;
  onError?: (err: unknown) => void;
  /** Region billing signal — host should end or block when credits hit zero. */
  onCreditsExhausted?: (info: { callSid: string | null; agentId: string | null }) => void;
  onVoiceSurfaceChange?: (surface: {
    status: string;
    elapsedSec: number;
    muted: boolean;
    paused: boolean;
    errorMessage: string | null;
    agentId: string | null;
    callSid: string | null;
    mode: 'browser' | 'inbound' | 'outbound' | null;
  }) => void;
  /**
   * Plan Part W2 — idle wake-word surface state (`off | wake_listening |
   * opening | active | unavailable | suspended`). Drives the mic indicator.
   */
  onWakeStateChange?: (snapshot: ChatWakeSurfaceStateSnapshot) => void;
};

export type ChatContact = {
  id: string;
  name: string;
  type: 'agent' | 'user' | 'group' | 'asset_agent';
  /** Asset instance id when type=asset_agent. */
  assetId?: string | null;
  /** Edge-ai agent key when type=asset_agent. */
  assetAgentKey?: string | null;
  /** Human-readable asset name when type=asset_agent. */
  assetName?: string | null;
  /** Owner of the asset, or an operator on someone else's asset. */
  relation?: 'owner' | 'operator' | null;
  unreadCount?: number;
  /**
   * Agent availability when type=agent (`Agent.contactStatus`).
   * `disabled` = owner turned the agent off (gray presence).
   */
  contactStatus?: 'available' | 'away' | 'disabled' | null;
  /** Sidecar Agent Mongo id when type=agent (after create/open). */
  agentId?: string | null;
  /** Region VE id when type=agent. */
  virtualEmployeeId?: string | null;
  /** Avatar image URL when available (http(s)/relative; never inline data from list). */
  avatarUrl?: string | null;
  /**
   * List media ref for post-load avatar hydrate via
   * `anx.ai-agents.virtual-employees.media.get`.
   */
  avatarRef?: {
    kind: string;
    value?: string;
    fileId?: string;
    slot?: string;
  } | null;
  /** Alternate ids (Mongo `_id`, legacy keys) that resolve to this contact. */
  aliases?: string[];
  /**
   * True when this agent came from the caller's owned VE list
   * (`anx.ai-agents.virtual-employees.list`), so the portal may deep-link to config.
   */
  canConfigure?: boolean;
  /** VE responsible owner (billing / admin contact). */
  responsibleUserId?: string | null;
  /** Org that owns the VE when scoped to an organization. */
  orgId?: string | null;
  /** Region VE scope — `global` platform agents appear in list-public. */
  scope?: 'global' | 'org' | 'user' | null;
};
