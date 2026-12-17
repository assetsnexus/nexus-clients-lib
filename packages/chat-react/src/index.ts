import './styles.css';

export { NexusChatApp } from './components/NexusChatApp.js';
export type { NexusChatAppProps } from './components/NexusChatApp.js';
export type { AppAgentHighlight } from './components/ConversationInbox.js';
export type { NexusAuthGate } from './components/NexusConnectGate.js';
export { ChatHome } from './home/ChatHome.js';
export type { ChatHomeProps } from './home/ChatHome.js';
export { PromptForwardButton } from './components/PromptForwardButton.js';
export type { PromptForwardButtonProps } from './components/PromptForwardButton.js';
export {
  PromptForwardDialog,
  LATEST_TARGET,
  type PromptForwardTarget,
} from './components/PromptForwardDialog.js';
export {
  forwardChatPrompt,
  registerChatPromptForwarder,
  hasChatPromptForwarder,
  type ChatPromptRequest,
  type ChatPromptTarget,
} from '@nexus/chat-core';
export {
  registerSurfaceBinding,
  updateSurfaceBinding,
  clearSurfaceBinding,
  listSurfaceBindings,
  surfaceBindingContextNote,
  buildSurfacePageTools,
  SURFACE_SAVE_TOOL,
  type SurfaceBinding,
  type SurfaceToolSchema,
} from '@nexus/chat-core';
export { mergePageToolSources } from './page-tools/merge-page-tools.js';
export {
  CHAT_COMMAND_CAPABILITIES,
  chatCommandsFor,
  type ChatCommandCapability,
} from '@nexus/chat-core';
export { NexusChatWidgetShell, readChatShellState } from './components/NexusChatWidgetShell.js';
export type {
  NexusChatWidgetShellProps,
  NexusChatWidgetMode,
  ChatShellPersistedState,
} from './components/NexusChatWidgetShell.js';
export { ContactList } from './components/ContactList.js';
export { CachedAvatarImage, isPictureCatalogAsset } from './components/CachedAvatarImage.js';
export type { CachedAvatarImageProps } from './components/CachedAvatarImage.js';
export { ThreadView } from './components/ThreadView.js';
export { Composer } from './components/Composer.js';
export { ContactActionSheet } from './components/ContactActionSheet.js';
export { VoiceLayout } from './components/VoiceLayout.js';
export { TtsSettingsDialog, TTS_DIALOG_TEST_PHRASE } from './components/TtsSettingsDialog.js';
export type { TtsSettingsDialogProps } from './components/TtsSettingsDialog.js';
export { VoiceAvatarCanvas, FALLBACK_VOICE_VRM } from './components/VoiceAvatarCanvas.js';
export type { VoiceAvatarCanvasProps } from './components/VoiceAvatarCanvas.js';
export { RoomsPanel } from './components/RoomsPanel.js';
export { ApprovalsStrip } from './components/ApprovalsStrip.js';
export { SubAgentsStrip } from './components/SubAgentsStrip.js';
// Plan Part C quick wins (C5 / C8 / C9).
export { PermissionSummaryCard } from './components/PermissionSummaryCard.js';
export type { PermissionSummaryCardProps } from './components/PermissionSummaryCard.js';
export { ExplainActionChip } from './components/ExplainActionChip.js';
export type { ExplainActionChipProps } from './components/ExplainActionChip.js';
export { PrecedentUsedChip } from './components/PrecedentUsedChip.js';
export { WorkingOnStrip } from './components/WorkingOnStrip.js';
export type { WorkingOnStripProps } from './components/WorkingOnStrip.js';
// Plan Part W3 — wake-word mic indicator + opt-in toggle.
export { WakeMicIndicator } from './components/WakeMicIndicator.js';
export type { WakeMicIndicatorProps } from './components/WakeMicIndicator.js';
export { loadWakeEngine, wakeEngineAvailable } from './components/wake-engine-bootstrap.js';
export type { WakeEngineChoice } from './components/wake-engine-bootstrap.js';
export {
  WAKE_NOT_AUTH_COPY,
  readWakeWordConfig,
  wakeIndicatorFacts,
  wakeIndicatorView,
  wakeToggleVisible,
} from './components/wake-word-chrome.js';
export type {
  WakeIndicatorView,
  WakePresenceConfig,
  WakeSurfaceState,
  WakeSurfaceStateSnapshot,
} from './components/wake-word-chrome.js';
export {
  buildPermissionSummary,
  permissionSummaryIsEmpty,
  maskAudience,
  summarizeArgs,
  explainLastAction,
  explainInputFromRun,
  explainHasReason,
  buildWorkingOnSummary,
  workingOnRunsFromTurns,
} from './chrome/chat-chrome-cards.js';
export type {
  PermissionSummaryInput,
  PermissionSummary,
  PermissionSummarySection,
  ExplainActionInput,
  ExplainAction,
  ExplainableToolRun,
  WorkingOnItem,
  WorkingOnSummary,
  WorkingOnRunInput,
  WorkingOnLedgerInput,
} from './chrome/chat-chrome-cards.js';
// Plan Part C1 — embodiment playback helpers.
export {
  readEmbodimentProfile,
  resolveEmbodimentFace,
  embodimentLipSyncEnabled,
  playAssistantEmbodiment,
  playSessionRoutine,
  unplayedAssistantTurns,
} from './components/embodiment-playback.js';
export type {
  EmbodimentFace,
  EmbodimentProfileLike,
  EmbodimentPlaybackHost,
} from './components/embodiment-playback.js';
export type { VoiceAvatarHost } from './components/VoiceAvatarCanvas.js';
// Dictation primitives reused by host-side voice loops (e.g. the desktop meeting
// voice pipeline: mic → STT → agent → TTS).
export { startMicCapture, blobToInlineAudio } from './dictation/recordAudio.js';
export { SpendChip } from './components/SpendChip.js';
export type { ContextSpendChipProps } from './components/SpendChip.js';
export { AdminRoutes } from './components/admin/AdminRoutes.js';
export type { AdminPageId } from './components/admin/AdminRoutes.js';
export { ToolTimelineRow } from './components/ToolTimelineRow.js';
export type { ToolTimelineRowProps } from './components/ToolTimelineRow.js';
export { PresenceStudio } from './components/PresenceStudio.js';
export type { PresenceStudioProps } from './components/PresenceStudio.js';
export { FileViewer } from './components/FileViewer.js';
export type { FileViewerTab, FileViewerProps } from './components/FileViewer.js';
export { WorkspaceStrip } from './components/workspace/WorkspaceStrip.js';
export { WorkspacePopup } from './components/workspace/WorkspacePopup.js';
export { ConfigSheet } from './components/config/ConfigSheet.js';
export type { ConfigSheetProps } from './components/config/ConfigSheet.js';
export {
  ClientToolGrantCard,
  DataAccessPromptCard,
  isDataAccessAppForbidden,
  planDataAccessResponse,
  PermissionElevationCard,
  PermissionElevationDock,
  ScaRequiredBanner,
} from './components/grants/GrantCards.js';
export type { DataAccessTransport } from './components/grants/GrantCards.js';
export { PendingPauseCardView } from './components/grants/PendingPauseCards.js';
export {
  AskUserChoiceWidget,
  PlanCardView,
  planFromPointer,
} from './components/AskUserChoiceWidget.js';
export type { ClientToolProp } from './page-tools/apply-page-tools-props.js';
export {
  applyToolsProps,
  applyClientToolsProps,
  applyPageToolsProp,
} from './page-tools/apply-page-tools-props.js';
export { CheckBackCard } from './components/grants/CheckBackCard.js';
export {
  pendingElevationPrompt,
  pendingElevationPrompts,
  unwrapElevationList,
  upsertElevationPrompt,
  removeElevationPrompt,
  withElevationResumeBinding,
} from './grants/pending-elevation.js';
export type { ElevationListRow } from './grants/pending-elevation.js';

export { FundingQuickSelect } from './components/FundingQuickSelect.js';
export type { FundingQuickSelectProps } from './components/FundingQuickSelect.js';
export { GuestContinue } from './components/GuestContinue.js';
export type { GuestContinueProps } from './components/GuestContinue.js';
export { ModelPicker, ModelPickerRow } from './components/ModelPicker.js';
export type { ModelPickerProps } from './components/ModelPicker.js';
export { hostingBadges, policyBadges } from './models/picker-row.js';
export type { HostingBadge, PolicyBadge } from './models/picker-row.js';
export { sanitizeProviderIconUrl, resolveModelProvider } from './models/providerMark.js';
export type { ModelProviderInfo } from './models/providerMark.js';
export { loadPickerModels, buildModelOverride, mergePickerModels } from './models/loadPickerModels.js';
export { mergeEntitledModelsForPicker } from './models/mergeEntitledModels.js';
export type { PickerModel } from './models/picker-types.js';

export {
  DEFAULT_THEME,
  DARK_THEME,
  LIGHT_THEME,
  NEXUS_THEME_PRESETS,
  resolveThemePreset,
  themeToCssVars,
  applyThemeToElement,
  applyThemePresetToElement,
} from './theme.js';
export type { NexusChatTheme, NexusThemePresetName } from './theme.js';
export type { ChatSlots } from './slots.js';
export type { ComposerControls, ComposerCallMode } from './components/composerHost.js';
export {
  DEFAULT_REACT_FEATURES,
  mergeReactFeatures,
  coreFeaturesFromReact,
} from './features.js';
export type { NexusChatReactFeatures } from './features.js';

export {
  createHostBridge,
  listenWindowMessages,
  parseHostMessage,
  drainStashedHostMessages,
  stashHostMessage,
} from './bridge/host-bridge.js';
export type {
  HostToSdkMessage,
  HostPrefillComposerMessage,
  HostPageSitemapMessage,
  HostPageScreenMessage,
  HostClientToolResultMessage,
  HostPageSitemapEntry,
  HostPageScreen,
  HostPageToolSchema,
  SdkToHostMessage,
  SdkClientToolCallMessage,
  HostBridge,
  ChatIdentitySession,
} from './bridge/host-bridge.js';
export { HOST_PREFILL_TEXT_MAX } from './bridge/host-bridge.js';
export type {
  HostChatCacheResultMessage,
  SdkChatCacheRequestMessage,
} from './bridge/host-bridge.js';
export { createWebViewChatCacheAdapter } from './webview/chat-cache-adapter.js';
export type {
  ChatCacheAdapter as WebViewChatCacheAdapter,
  ChatCacheTransport as WebViewChatCacheTransport,
  ChatCacheRequestMessage,
  ChatCacheResultMessage,
} from './webview/chat-cache-adapter.js';
export { createHostPageTools, HOST_GENERIC_PAGE_TOOLS } from './page-tools/host-page-tools.js';
export type { CreateHostPageToolsInput } from './page-tools/host-page-tools.js';

export {
  parseParticipantPresenceV1,
  mergeParticipantPresenceV1,
  createPresenceStore,
  readPresenceFromProfile,
  writePresenceIntoProfilePatch,
} from './presence/participant-presence.js';
export type { ParticipantPresenceV1 } from './presence/participant-presence.js';

export { renderChatMarkdown, CHAT_MARKDOWN_ROOT_CLASS } from './markdown.js';
export { sortContactsForList } from './utils/sortContacts.js';
export { createSendQueue } from './utils/sendQueue.js';
export type { SendQueue, QueuedSend } from './utils/sendQueue.js';
export { openContactThread, loadConversationHistory } from './utils/openContactFlow.js';
export { useChatState, useChatPanel, useCompanionState } from './hooks/useChatState.js';
export {
  createRegionCommandClient,
} from './webview/createRegionCommandClient.js';
export type {
  RegionCommandClientOptions,
  RegionIdentity,
} from './webview/createRegionCommandClient.js';

export {
  sanitizeHtml,
  wrapSanitizedHtmlDocument,
  renderMarkdown,
  normalizeSheetView,
  HTML_PURIFY_CONFIG,
  HTML_VIEWER_CSP,
} from './viewer/file-preview-sanitize.js';
export { detectPreviewKind, PREVIEW_KIND } from './viewer/preview-kind.js';
export {
  loadViewerPreview,
  type LoadedPreview,
  type ViewerFileRef,
} from './viewer/load-preview.js';
export { loadViewerPreviewDefault } from './viewer/load-preview-default.js';
export { contextUsagePercent, formatContextTokensLabel } from './utils/context-percent.js';
export { UsageBars } from './chrome/UsageBars.js';
export {
  summarizeSubAgentChip,
  subAgentChipLabel,
  worstSubAgentStatus,
} from './utils/sub-agent-chip.js';

export {
  createNexusChat,
  createRoomCrypto,
  createWebRoomCryptoStore,
  DEFAULT_FEATURES,
  findChatContact,
  createVoiceModeState,
  modeLabel,
  parsePendingPauseCard,
  parseModeChangedEvent,
  parseUserChoiceQuestion,
  parsePlanCard,
  parsePlanPointer,
  planProgressLabel,
  useModeTransition,
} from '@nexus/chat-core';
export type {
  NexusChat,
  CreateNexusChatOptions,
  RoomCrypto,
  RoomCryptoStore,
  LockedAgent,
  ChatContact,
  ChatTurn,
  ChatFeatures,
  VoiceLayoutMode,
  VoiceModeState,
  CommandClient,
  PageToolSource,
  PageToolSchema,
  PageToolPointer,
  PendingPauseCard,
  PendingApprovalCard,
  PendingModeSwitchCard,
  PendingClientToolCard,
  PendingPauseKind,
  ChatClientToolAccess,
  ChatModeChangedEvent,
  ChatExecutionMode,
  UserChoiceQuestion,
  UserChoiceQuestionOption,
  QuestionAnswer,
  PlanPointer,
  PlanCard,
  PlanTodoItem,
  ActivityEvent,
  ActivityEventData,
  /**
   * Plan §P6c — the framework-free companion slice every client renders from.
   * Re-exported so a Vue 2 / mobile host binds the same rules as React.
   */
  CompanionState,
  CompanionPhase,
  CompanionReactionBeat,
} from '@nexus/chat-core';
// Single label-precedence rule for conversation/room/contact rows, so hosts and
// the inbox never render a raw `conversationId` where a name belongs.
export {
  conversationTitleOf,
  UNTITLED_CONVERSATION_LABEL,
  type InboxRow,
  type ConversationRowView,
} from './inbox/inboxRows.js';
// Auto-voice preference: shared with the composer's toggle so a host settings
// screen can read/write the exact same flag (never a second source of truth).
export { readAutoVoice, writeAutoVoice, spokenTurnKey } from './chrome/auto-voice.js';
// Per-conversation voice activity: the event rail that keeps the conversation
// list, the chat surface and companion windows in sync about auto-voice and
// who is speaking. TTS is optional — a host that never enables it sees no
// events and every consumer degrades to "no voice".
export { useVoiceActivity } from './hooks/useVoiceActivity.js';
export { VoiceActivityIcon } from './components/VoiceActivityIcon.js';
export {
  voiceActivityStore,
  VoiceActivityStore,
  type VoiceActivityEvent,
  type VoiceActivityListener,
  type VoiceActivityState,
} from '@nexus/chat-core';
export {
  normalizeVoiceInterruptPolicy,
  shouldStopOnSend,
  shouldClearQueueOnSend,
  type VoiceInterruptPolicy,
} from './chrome/voice-interrupt.js';
export { createAutoSpeakQueue, type AutoSpeakQueue, type AutoSpeakController } from './chrome/auto-speak.js';

// Work trash widget (tasks/projects soft delete).
export { WorkTrashList, type WorkTrashListProps } from './work/WorkTrashList.js';

// Work widgets (tasks/projects): badges, agent assignment, project settings.
export {
  ProvenanceBadge,
  EditorRefBadge,
  FederationBadge,
  VisibilityPicker,
  VISIBILITY_OPTIONS,
  type VisibilityPickerProps,
} from './work/WorkBadges.js';
export {
  WorkAgentAssignDialog,
  type WorkAgentAssignDialogProps,
  type WorkAgentAssignmentDraft,
  type WorkAgentOption,
  type WorkRoleOption,
  type WorkThreadOption,
  type WorkAssignmentMode,
  type WorkNotifyChannel,
} from './work/WorkAgentAssignDialog.js';
export {
  WorkScrumSettingsPanel,
  type WorkScrumSettingsPanelProps,
  type WorkScrumConfig,
  type WorkCeremony,
} from './work/WorkScrumSettingsPanel.js';
export {
  WorkProjectSettingsPanel,
  type WorkProjectSettingsPanelProps,
  type WorkProjectAgentRow,
  type WorkAutomationConfig,
} from './work/WorkProjectSettingsPanel.js';
export {
  DraftReviewQueue,
  type DraftReviewQueueProps,
} from './work/DraftReviewQueue.js';
export {
  ShareDialog,
  type ShareDialogProps,
  type ShareDraft,
  type ShareAccess,
  type ShareAiAccess,
} from './work/ShareDialog.js';
export {
  WorkRequestQueue,
  type WorkRequestQueueProps,
  type WorkRequestRow,
} from './work/WorkRequestQueue.js';
export {
  WorkBoard,
  type WorkBoardProps,
  type WorkBoardTask,
  type WorkBoardDropRow,
} from './work/WorkBoard.js';
export { TaskList, type TaskListProps, type TaskListRow } from './work/TaskList.js';
export { ProjectList, type ProjectListProps, type ProjectListRow } from './work/ProjectList.js';
export { WorkHistory, type WorkHistoryProps, type WorkHistoryEvent } from './work/WorkHistory.js';
export {
  WorkExternalBindingBadge,
  type WorkExternalBindingBadgeProps,
  type WorkExternalBindingLike,
} from './work/WorkExternalBindingBadge.js';
export { NotesPanel, type NotesPanelProps, type NoteRow } from './work/NotesPanel.js';
export {
  TaskDetail,
  type TaskDetailProps,
  type TaskDetailTask,
  type TaskCommentRow,
} from './work/TaskDetail.js';
export {
  ProjectDetail,
  type ProjectDetailProps,
  type ProjectDetailProject,
  type ProjectMilestoneRow,
  type ProjectShareRow,
} from './work/ProjectDetail.js';
export {
  WorkExternalSourcePicker,
  type WorkExternalSourcePickerProps,
  type WorkExternalSourceValue,
  type ExternalSourceOption,
  type WorkExternalMode,
} from './work/WorkExternalSourcePicker.js';
export {
  WorkAgentRoleBadge,
  type WorkAgentRoleBadgeProps,
} from './work/WorkAgentRoleBadge.js';
export {
  WorkAutomationStatusBadge,
  type WorkAutomationStatusBadgeProps,
} from './work/WorkAutomationStatusBadge.js';
export {
  WorkPhaseBoard,
  type WorkPhaseBoardProps,
  type WorkPhaseBoardTask,
} from './work/WorkPhaseBoard.js';
export {
  WorkGanttChart,
  type WorkGanttChartProps,
} from './work/WorkGanttChart.js';
export {
  WorkSearchPreview,
  type WorkSearchPreviewProps,
  type WorkSearchResultRow,
} from './work/WorkSearchPreview.js';
export {
  WorkPerspectiveSwitcher,
  type WorkPerspectiveSwitcherProps,
  type WorkPerspectiveOption,
} from './work/WorkPerspectiveSwitcher.js';
