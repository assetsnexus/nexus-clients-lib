import {
  createNexusChat,
  AI_DISCLOSURE_REQUIRED,
  DEFAULT_FEATURES,
  mergeToolStreamEvents,
  rehydrateToolRunsFromHistory,
  patchToolRunStatus,
  applyStreamEventToTurns,
  pollWorkload,
  parseScheduleCheckBackResult,
  isScheduleCheckBackTool,
  parsePresentFileItems,
  parseMediaImages,
  parseUserChoiceOptions,
  parsePendingPauseCard,
  parsePendingApprovalCard,
  parsePendingModeSwitchCard,
  parsePendingClientToolCard,
  normalizePendingPauseKind,
  normalizePendingResumeDecision,
  parseUserChoiceQuestion,
  parsePlanPointer,
  buildQuestionAnswer,
  questionAnswerIsActionable,
  userChoiceQuestionIsExpired,
  parseModeChangedEvent,
  modeLabel,
  collectSubAgentRuns,
  activeSubAgentCountFromTurns,
  mapConversationListItem,
  subscribeConversationActivity,
  pauseAgentRun,
  cancelAgentRun,
  resumeAgentRun,
  messageAgentRun,
  getAgentRunPlan,
  listAgentRunTasks,
  updateAgentRunTask,
  listAgentRuns,
  getAgentRun,
} from '@nexus/chat-core';

export type {
  NexusChat,
  ChatFeatures,
  CreateNexusChatOptions,
  ChatContact,
  ChatToolRun,
  PresentFileItem,
  MediaCarouselImage,
  UserChoiceOption,
  ScheduleCheckBackResult,
  ChatSessionSummary,
  AgentRunSummary,
  SubAgentStripItem,
  MessageDelivery,
  ActivityConnectionStatus,
  ActivityEvent,
  ActivityEventData,
  ActivitySubscribeOptions,
  PendingPauseCard,
  PendingPauseKind,
  PendingApprovalCard,
  PendingModeSwitchCard,
  PendingClientToolCard,
  ClientToolAccess,
  ClientToolIndexEntry,
  UserChoiceQuestion,
  UserChoiceQuestionOption,
  UserChoiceQuestionTarget,
  UserChoiceQuestionStatus,
  QuestionAnswer,
  PlanTodoItem,
  PlanTodoStatus,
  PlanCard,
  PlanCardStatus,
  PlanPointer,
  ChatModeChangedEvent,
  ChatExecutionMode,
} from '@nexus/chat-core';
export {
  createNexusChat,
  AI_DISCLOSURE_REQUIRED,
  DEFAULT_FEATURES,
  mergeToolStreamEvents,
  rehydrateToolRunsFromHistory,
  patchToolRunStatus,
  applyStreamEventToTurns,
  pollWorkload,
  parseScheduleCheckBackResult,
  isScheduleCheckBackTool,
  parsePresentFileItems,
  parseMediaImages,
  parseUserChoiceOptions,
  parsePendingPauseCard,
  parsePendingApprovalCard,
  parsePendingModeSwitchCard,
  parsePendingClientToolCard,
  normalizePendingPauseKind,
  normalizePendingResumeDecision,
  parseUserChoiceQuestion,
  parsePlanPointer,
  buildQuestionAnswer,
  questionAnswerIsActionable,
  userChoiceQuestionIsExpired,
  parseModeChangedEvent,
  modeLabel,
  collectSubAgentRuns,
  activeSubAgentCountFromTurns,
  mapConversationListItem,
  subscribeConversationActivity,
  pauseAgentRun,
  cancelAgentRun,
  resumeAgentRun,
  messageAgentRun,
  getAgentRunPlan,
  listAgentRunTasks,
  updateAgentRunTask,
  listAgentRuns,
  getAgentRun,
};

export { renderChatMarkdown, markdownHasTable, CHAT_MARKDOWN_ROOT_CLASS } from './markdown';
export {
  MediaToolWidget,
  AskUserChoiceToolWidget,
  PendingPauseCardWidget,
  ScheduleCheckBackToolWidget,
  StorageFileToolWidget,
  DefaultToolRunWidget,
  ModeRefusalChipWidget,
  SubAgentRunWidget,
  SubAgentsStrip,
  DeliveryModePicker,
  ToolCallTimeline,
  toolTimelineProps,
  normalizeToolRun,
  toolStatusClass,
  ensureToolWidgetStyles,
  TOOL_WIDGET_CSS,
} from './tools';

export { default as NexusChatPanel } from './panel/NexusChatPanel.vue';
export { default as LinkedSubChatBanner } from './panel/LinkedSubChatBanner.vue';
export { default as SpeakTurnWidget } from './panel/SpeakTurnWidget.vue';
export { default as VoiceSettingsDialog } from './panel/VoiceSettingsDialog.vue';
export { default as ConversationBillingPopover } from './panel/ConversationBillingPopover.vue';
export { default as GroupRoomLeaveSection } from './panel/GroupRoomLeaveSection.vue';
export {
  DEFAULT_PANEL_LABELS,
  formatCallDuration,
  formatCreditCents,
  formatMoneyMinor,
  spendLabelForCurrency,
} from './panel/labels';
export type { NexusChatPanelLabels } from './panel/labels';

export { default as RealtimeCallPanel } from './voice/RealtimeCallPanel.vue';
export { default as ActivePhoneChip } from './voice/ActivePhoneChip.vue';
export { default as CallModeChooserModal } from './voice/CallModeChooserModal.vue';

export function contactsFromChat(chat: {
  getState: () => { contacts: Array<{ id: string; name: string; type: string }> };
}) {
  return chat.getState().contacts;
}

export function contactRowProps(contact: {
  id: string;
  name: string;
  type: string;
  unreadCount?: number;
}) {
  return {
    key: contact.id,
    id: contact.id,
    name: contact.name,
    type: contact.type,
    unreadCount: contact.unreadCount || 0,
    isAgent: contact.type === 'agent',
  };
}

export function realtimeCallPanelProps(surface: {
  status?: string;
  elapsedSec?: number;
  muted?: boolean;
  paused?: boolean;
  errorMessage?: string | null;
  mode?: string | null;
}) {
  return {
    status: surface?.status || 'idle',
    elapsedSec: Number(surface?.elapsedSec) || 0,
    muted: !!surface?.muted,
    paused: !!surface?.paused,
    errorMessage: surface?.errorMessage || null,
    mode: surface?.mode || 'browser',
  };
}

export { default as FundingQuickSelect } from './panel/FundingQuickSelect.vue';

export function activePhoneChipProps(surface: {
  status?: string;
  elapsedSec?: number;
  muted?: boolean;
  paused?: boolean;
  label?: string;
}) {
  return {
    status: surface?.status || 'idle',
    elapsedSec: Number(surface?.elapsedSec) || 0,
    muted: !!surface?.muted,
    paused: !!surface?.paused,
    label: surface?.label || '',
  };
}

// Work trash widget (tasks/projects soft delete).
export { default as WorkTrashList } from './work/WorkTrashList.vue';

// Work widgets (tasks/projects): badges, agent assignment, project settings.
export { default as ProvenanceBadge } from './work/ProvenanceBadge.vue';
export { default as EditorRefBadge } from './work/EditorRefBadge.vue';
export { default as FederationBadge } from './work/FederationBadge.vue';
export { default as VisibilityPicker } from './work/VisibilityPicker.vue';
export { default as WorkAgentAssignDialog } from './work/WorkAgentAssignDialog.vue';
export { default as WorkScrumSettingsPanel } from './work/WorkScrumSettingsPanel.vue';
export { default as WorkProjectSettingsPanel } from './work/WorkProjectSettingsPanel.vue';
export { default as DraftReviewQueue } from './work/DraftReviewQueue.vue';
export { default as ShareDialog } from './work/ShareDialog.vue';
export { default as WorkRequestQueue } from './work/WorkRequestQueue.vue';
export { default as WorkBoard } from './work/WorkBoard.vue';
export { default as TaskList } from './work/TaskList.vue';
export { default as ProjectList } from './work/ProjectList.vue';
export { default as WorkHistory } from './work/WorkHistory.vue';
export { default as WorkExternalBindingBadge } from './work/WorkExternalBindingBadge.vue';
export { default as NotesPanel } from './work/NotesPanel.vue';
export { default as TaskDetail } from './work/TaskDetail.vue';
export { default as ProjectDetail } from './work/ProjectDetail.vue';
export { default as WorkExternalSourcePicker } from './work/WorkExternalSourcePicker.vue';
export { default as WorkAgentRoleBadge } from './work/WorkAgentRoleBadge.vue';
export { default as WorkAutomationStatusBadge } from './work/WorkAutomationStatusBadge.vue';
export { default as WorkPhaseBoard } from './work/WorkPhaseBoard.vue';
export { default as WorkGanttChart } from './work/WorkGanttChart.vue';
export { default as WorkSearchPreview } from './work/WorkSearchPreview.vue';
export { default as WorkPerspectiveSwitcher } from './work/WorkPerspectiveSwitcher.vue';
