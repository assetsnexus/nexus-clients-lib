import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const dts = `import type { ComponentType, PointerEvent, ReactNode } from 'react';
export type {
  NexusChat,
  CreateNexusChatOptions,
  RoomCrypto,
  RoomCryptoStore,
  ChatContact,
  ChatTurn,
  ChatFeatures,
  CommandClient,
  PageToolSource,
  // Live user-inbox activity shapes: hosts (desktop, app) consume these to
  // refresh an affected conversation and raise an OS notification for a
  // background agent message that arrived with no per-conversation stream.
  ActivityEvent,
  ActivityEventData,
  // Plan §P6c — the framework-free companion slice every client renders from.
  // Declared here because the published entry is hand-written rather than
  // generated, so a host that only consumes dist still sees the companion surface.
  CompanionState,
  CompanionPhase,
  CompanionReactionBeat,
} from '@nexus/chat-core';

export declare function createNexusChat(...args: unknown[]): import('@nexus/chat-core').NexusChat;
export declare const DEFAULT_FEATURES: import('@nexus/chat-core').ChatFeatures;
export declare function findChatContact(...args: unknown[]): import('@nexus/chat-core').ChatContact | null;
export declare function createRoomCrypto(...args: unknown[]): import('@nexus/chat-core').RoomCrypto;
export declare function createWebRoomCryptoStore(...args: unknown[]): import('@nexus/chat-core').RoomCryptoStore;

export declare const NexusChatApp: ComponentType<NexusChatAppProps>;
export type NexusChatAppProps = Record<string, unknown> & {
  /** Client-side E2E (client_v1) room crypto (device key + room-key wrap). */
  roomCrypto?: import('@nexus/chat-core').RoomCrypto;
  /** Active theme mode for the 3D stage (dark/light). */
  themeMode?: 'dark' | 'light';
  /** Standing client tools, registered on the internal controller. */
  tools?: Array<{
    descriptor: { name: string; description?: string; parameters?: Record<string, unknown> };
    handler: (args: unknown) => Promise<unknown> | unknown;
  }>;
  /** Page tools for the open screen; swapped with the setPageTools controller method. */
  pageTools?: import('@nexus/chat-core').PageToolSource | null;
  surfacePageTools?: import('@nexus/chat-core').PageToolSource | null;
  confirmSurfaceSave?: (label: string) => Promise<boolean> | boolean;
  /** Home dashboard layout (widget order / hidden ids). */
  homeLayout?: import('@nexus/chat-home').HomeLayoutConfig;
  /** Extra home applets (e.g. a Nexus app's own tools). */
  homeApplets?: import('@nexus/chat-home').HomeAppletDefinition[];
  /** Back-compat alias for applets. */
  homeWidgets?: import('@nexus/chat-home').HomeWidgetDefinition[];
  /** Shared durable cache for home payloads; defaults to the chat cache. */
  homeCache?: import('@nexus/chat-home').HomeCache;
  homePublicFilesBaseUrl?: string;
  homeRegionBaseUrl?: string;
  homePortalBaseUrl?: string;
  homeFileOpener?: 'auto' | 'inline' | 'portal';
  homeFileEvents?: import('@nexus/chat-home').HomeFileOpenEventSink;
  /** This client's own Nexus OAuth client id; the Apps applet hides "Open" for it. */
  selfClientId?: string;
  onHomeOpenApps?: () => void;
  notificationsEnabled?: boolean;
  onToggleNotifications?: (enabled: boolean) => void;
  onConfigureNotifications?: () => void;
  onHomeOpenUrl?: (url: string) => void;
  onHomeOpenWidget?: (widgetId: string) => void;
  onHomeActionPerformed?: (widgetId: string, actionId: string) => void;
  openFileRequest?: {
    file: {
      id: string;
      name: string;
      mimeType?: string | null;
      url?: string | null;
      downloadUrl?: string | null;
    };
    token: number;
  } | null;
  onHomeInstallApp?: (clientId: string) => void;
  onHomeGrant?: (gap: import('@nexus/chat-home').HomePermissionGap) => void;
};

export type ChatHomeProps = Record<string, unknown> & {
  chat?: import('@nexus/chat-core').NexusChat;
  client: import('@nexus/chat-core').CommandClient;
  identity: import('@nexus/chat-home').HomeIdentity;
  identities?: import('@nexus/chat-home').HomeIdentityRef[];
  sendAs?: (
    identityKey: string,
    command: string,
    payload?: Record<string, unknown>,
  ) => Promise<unknown>;
  cache: import('@nexus/chat-home').HomeCache;
  publicFilesBaseUrl?: string;
  portalBaseUrl?: string;
  regionBaseUrl?: string;
  selfClientId?: string;
  fileOpenMode?: import('@nexus/chat-home').HomeFileOpenMode;
  fileOpenEvents?: import('@nexus/chat-home').HomeFileOpenEventSink;
  notificationsEnabled?: boolean;
  onToggleNotifications?: (enabled: boolean) => void;
  onConfigureNotifications?: () => void;
  layout?: import('@nexus/chat-home').HomeLayoutConfig;
  widgets?: import('@nexus/chat-home').HomeWidgetDefinition[];
  applets?: import('@nexus/chat-home').HomeAppletDefinition[];
  onOpenAgent?: (agentId: string) => void | Promise<void>;
  onOpenUrl?: (url: string) => void;
  onOpenFile?: (file: import('@nexus/chat-home').HomeFileRef) => void;
  onOpenConversation?: (conversationId: string, agentId?: string) => void;
  onOpenWorkspace?: (workspaceId: string, name?: string) => void;
  onOpenCanvas?: (ref: {
    fileId?: string;
    folderId?: string;
    workspaceId?: string;
    name?: string;
    mimeType?: string;
  }) => void;
  onCreateCanvas?: () => void;
  appletActions?: (input: { widgetId: string; variant?: string }) => Array<{
    id: string;
    label: string;
    onClick: () => void;
  }>;
  onOpenApps?: () => void;
  onOpenWidget?: (widgetId: string) => void;
  onActionPerformed?: (widgetId: string, actionId: string) => void;
};
export declare const ChatHome: ComponentType<ChatHomeProps>;

export type PromptForwardTarget = {
  id?: string;
  label: string;
  kind: 'latest' | 'conversation' | 'agent';
  subtitle?: string;
  avatarUrl?: string;
};
export declare const LATEST_TARGET: PromptForwardTarget;
export declare function PromptForwardDialog(props: {
  prompt: string;
  targets: PromptForwardTarget[];
  onSelect: (target: PromptForwardTarget) => void;
  onClose: () => void;
}): JSX.Element;
export type PromptForwardButtonProps = {
  prompt: string;
  preferredAgentId?: string;
  preferredAgentLabel?: string;
  targets?: PromptForwardTarget[];
  label?: string;
  source?: string;
  disabled?: boolean;
  onForwarded?: (target: PromptForwardTarget) => void;
  className?: string;
  style?: CSSProperties;
};
export declare function PromptForwardButton(props: PromptForwardButtonProps): JSX.Element;
export type { ChatPromptRequest, ChatPromptTarget } from '@nexus/chat-core';
export {
  CHAT_COMMAND_CAPABILITIES,
  chatCommandsFor,
  type ChatCommandCapability,
} from '@nexus/chat-core';
export declare function forwardChatPrompt(request: import('@nexus/chat-core').ChatPromptRequest): {
  queued: boolean;
};
export declare function hasChatPromptForwarder(): boolean;
export declare function registerChatPromptForwarder(
  next: ((request: import('@nexus/chat-core').ChatPromptRequest) => void | Promise<void>) | null,
): () => void;

export type SurfaceBinding = import('@nexus/chat-core').SurfaceBinding;
export type SurfaceToolSchema = import('@nexus/chat-core').SurfaceToolSchema;
export declare const SURFACE_SAVE_TOOL: string;
export declare function registerSurfaceBinding(binding: import('@nexus/chat-core').SurfaceBinding): () => void;
export declare function updateSurfaceBinding(id: string, patch: Partial<import('@nexus/chat-core').SurfaceBinding>): void;
export declare function clearSurfaceBinding(id: string): void;
export declare function listSurfaceBindings(): import('@nexus/chat-core').SurfaceBinding[];
export declare function surfaceBindingContextNote(list?: import('@nexus/chat-core').SurfaceBinding[]): string;
export declare function buildSurfacePageTools(options?: {
  bindings?: () => import('@nexus/chat-core').SurfaceBinding[];
  confirmSave?: (binding: import('@nexus/chat-core').SurfaceBinding) => Promise<boolean> | boolean;
}): import('@nexus/chat-core').PageToolSource;
export declare function mergePageToolSources(
  ...sources: Array<import('@nexus/chat-core').PageToolSource | null | undefined>
): import('@nexus/chat-core').PageToolSource | null;
export type NexusChatWidgetMode = 'floating' | 'docked' | 'split';
export type NexusChatWidgetShellProps = NexusChatAppProps & {
  title?: string;
  storageKey?: string;
  defaultMode?: NexusChatWidgetMode;
  defaultWidth?: number;
  defaultHeight?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidthRatio?: number;
  maxHeightRatio?: number;
  defaultDockWidth?: number;
  minDockWidth?: number;
  maxDockWidthRatio?: number;
  /** Element to narrow while docked (CSS selector); restores its padding on float/close. */
  dockTargetSelector?: string;
  /** Controlled open state. Omit to let the shell own it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Persist the open/closed state in storageKey (default true). */
  persistOpen?: boolean;
  /** Hide the built-in FAB (the host renders its own trigger). */
  showFab?: boolean;
  fabPosition?: 'bottom-left' | 'bottom-right';
  onModeChange?: (mode: NexusChatWidgetMode) => void;
};
export type ChatShellPersistedState = {
  open?: boolean;
  mode?: NexusChatWidgetMode;
  layout?: { x: number; y: number; width: number; height: number };
  dockWidth?: number;
};
export declare function readChatShellState(storageKey: string): ChatShellPersistedState;
export declare const NexusChatWidgetShell: ComponentType<NexusChatWidgetShellProps>;
export declare const ContactList: ComponentType<Record<string, unknown>>;
export declare const ThreadView: ComponentType<Record<string, unknown>>;
export declare const Composer: ComponentType<Record<string, unknown>>;
export declare const ContactActionSheet: ComponentType<Record<string, unknown>>;
export declare const VoiceLayout: ComponentType<Record<string, unknown>>;
export declare const TtsSettingsDialog: ComponentType<Record<string, unknown>>;
export declare const TTS_DIALOG_TEST_PHRASE: string;
export declare const RoomsPanel: ComponentType<Record<string, unknown>>;
export declare const ApprovalsStrip: ComponentType<Record<string, unknown>>;
export declare const SubAgentsStrip: ComponentType<Record<string, unknown>>;
export declare const SpendChip: ComponentType<Record<string, unknown>>;
export declare const AdminRoutes: ComponentType<Record<string, unknown>>;
export declare const ToolTimelineRow: ComponentType<Record<string, unknown>>;

export type NexusChatTheme = Record<string, unknown>;
export type NexusThemePresetName = 'light' | 'dark';
export declare const DEFAULT_THEME: NexusChatTheme;
export declare const DARK_THEME: NexusChatTheme;
export declare const LIGHT_THEME: NexusChatTheme;
export declare const NEXUS_THEME_PRESETS: Record<NexusThemePresetName, NexusChatTheme>;
export declare function resolveThemePreset(name?: NexusThemePresetName | null): NexusChatTheme;
export declare function themeToCssVars(theme?: NexusChatTheme): Record<string, string>;
export declare function applyThemeToElement(el: HTMLElement, theme?: NexusChatTheme): void;
export declare function applyThemePresetToElement(
  el: HTMLElement,
  name?: NexusThemePresetName | null,
): void;

export type ComposerCallMode = 'browser' | 'phone' | 'dial-in';
export type ComposerControls = {
  attachments: { pending: { name: string }[]; pick: () => void; remove: (index: number) => void };
  dictation: {
    phase: 'idle' | 'recording' | 'cancel' | 'working';
    note: string | null;
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerCancel: () => void;
  };
  call: {
    supported: boolean;
    active: boolean;
    status: string | null;
    toMasked: string | null;
    dialIn: { phone: string | null; accessCode: string | null } | null;
    start: (mode: ComposerCallMode) => Promise<void>;
    end: () => Promise<void>;
  };
  error: string | null;
};

/**
 * Model-picker catalog shapes. Re-exported from the runtime entry, so the types
 * must be declared here too — hosts read the same catalog the picker renders.
 */
export type PickerModel = {
  id: string;
  modelRef?: string;
  label: string;
  externalModelId?: string;
  providerId?: string | null;
  iconUrl?: string | null;
  intelligenceIndex: number | null;
  inputPerM: number | null;
  outputPerM: number | null;
  cachedPerM: number | null;
  cachedPerMSource: 'catalog' | 'derived' | null;
  costCurrency: string | null;
  chatPriceCreditsPerMillion: number | null;
  preferredHostingType?: import('@nexus/chat-core').ChatModelOverride['preferredHostingType'];
  availableHostingTypes: string[];
  visionSupported?: boolean;
  subscriptionIds?: string[];
  capabilities?: string[];
  category?: string | null;
  dataPolicyBadges?: string[];
};

export declare function loadPickerModels(
  client: import('@nexus/chat-core').CommandClient,
  opts?: { employeeId?: string | null },
): Promise<PickerModel[]>;
export declare function mergePickerModels(...args: unknown[]): PickerModel[];
export declare function buildModelOverride(
  selectedId: string | null | undefined,
  models: PickerModel[],
): import('@nexus/chat-core').ChatModelOverride | null;

export type HostingBadge = {
  key: string;
  short: string;
  label: string;
  preferred: boolean;
};
export type PolicyBadge = { key: string; short: string; label: string };
export declare function hostingBadges(
  types: readonly string[] | null | undefined,
  opts?: { preferred?: string | null },
): HostingBadge[];
export declare function policyBadges(
  badges: readonly string[] | null | undefined,
): PolicyBadge[];

export type ChatSlots = {
  header?: ComponentType<any>;
  headerActions?: ComponentType<any>;
  composer?: ComponentType<any>;
  empty?: ComponentType<any>;
  contactRow?: ComponentType<any>;
};

export type NexusChatReactFeatures = import('@nexus/chat-core').ChatFeatures & {
  adminPanels?: boolean;
  homeDashboard?: boolean;
};
export declare const DEFAULT_REACT_FEATURES: NexusChatReactFeatures;
export declare function mergeReactFeatures(partial?: Partial<NexusChatReactFeatures>): NexusChatReactFeatures;
export declare function coreFeaturesFromReact(features: NexusChatReactFeatures): import('@nexus/chat-core').ChatFeatures;

export declare function createHostBridge(input: Record<string, unknown>): { postToHost: Function; dispose: Function };
export declare function listenWindowMessages(onFromHost: Function, targetOrigin?: string): () => void;
export declare function parseHostMessage(raw: unknown): unknown;

/** Dictation primitives reused by host-side voice loops (mic → STT → agent → TTS). */
export declare function startMicCapture(opts?: {
  onChunk?: (frame: ArrayBuffer) => void;
}): Promise<{ stop: () => Promise<Blob>; cancel: () => void }>;
export declare function blobToInlineAudio(
  blob: Blob,
  filename: string,
): Promise<import('@nexus/chat-core').IoDescriptor>;

export type ChatIdentitySession = {
  key: string;
  label: string;
  userId: string;
  orgId: string | null;
  role: string | null;
  deviceId: string | null;
  token: string;
  avatarUrl: string | null;
  orgLogo: string | null;
};
export type HostToSdkMessage = { type: string; [k: string]: unknown };
export type SdkToHostMessage = { type: string; [k: string]: unknown };

export type RegionIdentity = {
  userId?: string | null;
  orgId?: string | null;
  role?: string | null;
  deviceId?: string | null;
  token: string;
};
export type RegionCommandCryptoAdapter = {
  enabled: boolean;
  seal(
    command: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<{ crypto: unknown; payload: Record<string, unknown> } | null>;
  unseal(response: unknown): Promise<unknown>;
};
export type RegionCommandClientOptions = {
  apiBaseUrl: string;
  identity: RegionIdentity;
  fetchFn?: typeof fetch;
  /** Host hook: fetch a JWT-gated audio URL with auth, return a playable URL. */
  fetchAudio?: (url: string) => Promise<string | null>;
  /** Optional command-payload crypto adapter (off by default). */
  crypto?: RegionCommandCryptoAdapter;
};
export declare function createRegionCommandClient(
  opts: RegionCommandClientOptions,
): import('@nexus/chat-core').CommandClient & {
  updateAuth: (next: { apiBaseUrl?: string; identity?: RegionIdentity }) => void;
};

export type PageToolSource = import('@nexus/chat-core').PageToolSource;
export type PageToolSchema = import('@nexus/chat-core').PageToolSchema;
export type HostPageSitemapEntry = { path: string; title: string; summary?: string };
export type HostPageToolSchema = {
  name: string;
  description?: string;
  parameters?: { type?: string; properties?: Record<string, unknown>; required?: string[] };
};
export type HostPageScreen = {
  path: string;
  title: string;
  summary?: string;
  instructions?: string;
  tools?: HostPageToolSchema[];
};
export type HostPageSitemapMessage = { type: 'pageSitemap'; pages: HostPageSitemapEntry[] };
export type HostPageScreenMessage = { type: 'pageScreen'; screen: HostPageScreen | null };
export type HostClientToolResultMessage = {
  type: 'clientToolResult';
  requestId: string;
  result?: unknown;
  error?: string;
};
export type SdkClientToolCallMessage = {
  type: 'clientToolCall';
  requestId: string;
  name: string;
  args: Record<string, unknown>;
};
export type SdkNavigateMessage = { type: 'navigate'; path: string };
export declare const HOST_GENERIC_PAGE_TOOLS: PageToolSchema[];
export declare function createHostPageTools(input: {
  getSitemap: () => HostPageSitemapEntry[];
  getScreen: () => HostPageScreen | null;
  navigate?: (path: string) => void | Promise<void>;
  runHostTool?: (name: string, args: Record<string, unknown>) => Promise<unknown> | unknown;
}): PageToolSource;

export type ParticipantPresenceV1 = Record<string, unknown>;
export declare function parseParticipantPresenceV1(raw: unknown): ParticipantPresenceV1 | null;
export declare function mergeParticipantPresenceV1(base: ParticipantPresenceV1 | null | undefined, patch: ParticipantPresenceV1 | null | undefined): ParticipantPresenceV1;
export declare function createPresenceStore(storageKeyPrefix: string): { get: Function; set: Function; clear: Function };
export declare function readPresenceFromProfile(profileLike: unknown): ParticipantPresenceV1 | null;
export declare function writePresenceIntoProfilePatch(doc: ParticipantPresenceV1): Record<string, unknown>;

export declare function renderChatMarkdown(text: string): string;
export declare const CHAT_MARKDOWN_ROOT_CLASS: string;
export declare function sortContactsForList(contacts: import('@nexus/chat-core').ChatContact[], conversationRows?: unknown[]): import('@nexus/chat-core').ChatContact[];
export declare function createSendQueue(): { list: Function; enqueue: Function; remove: Function; markError: Function };
export declare function openContactThread(chat: import('@nexus/chat-core').NexusChat, contactId: string, contact?: import('@nexus/chat-core').ChatContact, opts?: { forceNew?: boolean }): Promise<{ conversationId: string | null; created?: boolean }>;
export declare function loadConversationHistory(client: import('@nexus/chat-core').CommandClient, chat: import('@nexus/chat-core').NexusChat, conversationId: string): Promise<void>;
export declare function useChatState(chat: import('@nexus/chat-core').NexusChat): import('@nexus/chat-core').ChatState;
export declare function useChatPanel(chat: import('@nexus/chat-core').NexusChat): { state: import('@nexus/chat-core').ChatState; panel: import('@nexus/chat-core').PanelState | null };
/**
 * Plan §P6c — the live companion slice. Subscribes through
 * \`useSyncExternalStore\`, so an async mood shift (a silent warm \`skip\` tick or a
 * post-turn appraisal) re-renders the host even though no new turn arrived.
 */
export declare function useCompanionState(chat: import('@nexus/chat-core').NexusChat): import('@nexus/chat-core').CompanionState;

/**
 * Shared "Auto voice" toggle (composer button + host settings read/write the
 * same flag), plus the stable per-turn key used to dedupe spoken replies.
 */
export declare function readAutoVoice(fallback?: boolean): boolean;
export declare function writeAutoVoice(value: boolean): void;
export declare function spokenTurnKey(turn: { id?: string | null; role?: string | null; text?: string | null }): string;
export type VoiceInterruptPolicy = 'skip_current' | 'clear_queue' | 'off';
export declare function normalizeVoiceInterruptPolicy(value: unknown): VoiceInterruptPolicy;
export declare function shouldStopOnSend(policy: VoiceInterruptPolicy): boolean;
export declare function shouldClearQueueOnSend(policy: VoiceInterruptPolicy): boolean;
export type AutoSpeakController = {
  speak(text: string): Promise<void>;
  cancel(): Promise<void> | void;
};
export type AutoSpeakQueue = {
  speak(text: string, agentId: string | null): void;
  interrupt(): void;
  cancel(): void;
  reset(): void;
  isBusy(): boolean;
};
export declare function createAutoSpeakQueue(deps: {
  createController: (agentId: string | null) => AutoSpeakController;
  getInterruptPolicy?: () => VoiceInterruptPolicy;
}): AutoSpeakQueue;

/**
 * Per-conversation voice activity: the event rail that keeps the conversation
 * list, the chat surface and companion windows in sync about auto-voice and
 * who is speaking. TTS is optional — a host that never enables it sees no
 * events and every consumer degrades to "no voice".
 */
export type VoiceActivityState = {
  conversationId: string;
  autoVoice: boolean;
  speaking: boolean;
  turnId: string | null;
  text: string | null;
};
export type VoiceActivityEvent =
  | { type: 'auto-voice-toggle'; conversationId: string; enabled: boolean }
  | { type: 'speaking-start'; conversationId: string; turnId: string; text: string }
  | { type: 'speaking-end'; conversationId: string }
  | { type: 'cancel-speech'; conversationId: string };
export type VoiceActivityListener = (event: VoiceActivityEvent) => void;
export declare class VoiceActivityStore {
  subscribe(listener: VoiceActivityListener): () => void;
  getState(conversationId: string): VoiceActivityState;
  emit(event: VoiceActivityEvent): void;
  setAutoVoice(conversationId: string, enabled: boolean): void;
  speakingStart(conversationId: string, turnId: string, text: string): void;
  speakingEnd(conversationId: string): void;
  cancelSpeech(conversationId: string): void;
  reset(): void;
  close(): void;
}
export declare const voiceActivityStore: VoiceActivityStore;
export declare function useVoiceActivity(
  conversationId: string | null | undefined,
  store?: VoiceActivityStore,
): VoiceActivityState;
export declare const VoiceActivityIcon: ComponentType<{
  conversationId: string;
  title?: string;
  store?: VoiceActivityStore;
}>;

// ── File preview model (shared by hosts that render their own viewer) ──────
export type ViewerFileRef = {
  id: string;
  name: string;
  mimeType?: string | null;
  url?: string | null;
  downloadUrl?: string | null;
};
export type LoadedPreview =
  | { kind: 'image'; objectUrl: string }
  | { kind: 'audio'; objectUrl: string }
  | { kind: 'video'; objectUrl: string }
  | { kind: 'text'; text: string }
  | { kind: 'markdown'; html: string }
  | { kind: 'html'; srcdoc: string }
  | { kind: 'office-word'; srcdoc: string }
  | { kind: 'office-sheet'; sheetName: string; rows: unknown[][]; sheets: string[] }
  | {
      kind: 'office-slide';
      slides: Array<{ index: number; text: string; images: string[] }>;
      downloadUrl: string | null;
    }
  | { kind: 'pdf'; objectUrl: string }
  | { kind: 'other'; downloadUrl: string | null; message: string };
export declare const PREVIEW_KIND: {
  readonly TEXT: 'text';
  readonly MARKDOWN: 'markdown';
  readonly HTML: 'html';
  readonly PDF: 'pdf';
  readonly IMAGE: 'image';
  readonly AUDIO: 'audio';
  readonly VIDEO: 'video';
  readonly OFFICE_WORD: 'office-word';
  readonly OFFICE_SHEET: 'office-sheet';
  readonly OFFICE_SLIDE: 'office-slide';
  readonly OTHER: 'other';
};
export type PreviewKind = (typeof PREVIEW_KIND)[keyof typeof PREVIEW_KIND];
export declare function detectPreviewKind(
  contentType?: string | null,
  name?: string | null,
): PreviewKind;
export declare function loadViewerPreview(
  file: ViewerFileRef,
  deps: {
    purify: { sanitize: (dirty: string, config?: unknown) => string };
    parseMarkdown: (src: string) => string;
  },
): Promise<LoadedPreview>;
export declare function loadViewerPreviewDefault(file: ViewerFileRef): Promise<LoadedPreview>;
`;

writeFileSync(join(dir, 'index.d.ts'), dts);
writeFileSync(join(dir, 'index.d.cts'), dts);
console.log('wrote dist/index.d.ts');
