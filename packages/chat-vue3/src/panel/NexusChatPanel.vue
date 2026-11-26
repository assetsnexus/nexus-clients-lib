<template>
  <div class="nexus-chat-panel" :class="{ collapsed: collapsed }">
    <div class="nexus-chat-panel__header">
      <div class="nexus-chat-panel__header-left">
        <div class="nexus-chat-panel__avatar-stack" aria-hidden="true">
          <img
            v-if="resolvedOwnerAvatarUrl"
            class="nexus-chat-panel__owner-logo"
            :src="resolvedOwnerAvatarUrl"
            alt=""
          />
          <div v-if="contactAvatarUrl" class="nexus-chat-panel__avatar">
            <img :src="contactAvatarUrl" alt="" />
          </div>
        </div>
        <span class="nexus-chat-panel__title">{{ contactName }}</span>
        <span v-if="resolvedPanel.unreadCount" class="nexus-badge">{{ resolvedPanel.unreadCount }}</span>
      </div>
      <div class="nexus-chat-panel__header-actions">
        <slot name="header-actions" />
        <button type="button" class="nexus-btn-link" title="Context" @click="$emit('toggle-context')">
          ◉
        </button>
        <button type="button" class="nexus-btn-link" @click="$emit('toggle-collapse')">
          {{ collapsed ? '▴' : '▾' }}
        </button>
        <button type="button" class="nexus-btn-link nexus-btn-link--danger" @click="$emit('close')">
          ×
        </button>
      </div>
    </div>

    <div v-show="!collapsed" class="nexus-chat-panel__body">
      <aside v-if="sidebarOpen" class="nexus-chat-panel__sidebar">
        <div class="nexus-sidebar-title">{{ resolvedLabels.contacts }}</div>
        <ul class="nexus-contacts-list">
          <li
            v-for="c in resolvedContacts"
            :key="c.id"
            class="nexus-contact-row"
            :class="{ active: c.id === resolvedPanel.contactId }"
            @click="$emit('select-contact', c)"
          >
            <div class="nexus-contact-row__top">
              <span>{{ c.name }}</span>
              <span v-if="c.unreadCount" class="nexus-badge">{{ c.unreadCount }}</span>
            </div>
            <div v-if="c.lastMessagePreview" class="nexus-contact-preview">{{ c.lastMessagePreview }}</div>
          </li>
        </ul>
        <div v-if="rooms.length" class="nexus-sidebar-title">{{ resolvedLabels.rooms }}</div>
        <ul v-if="rooms.length" class="nexus-contacts-list">
          <li
            v-for="room in rooms"
            :key="room.id"
            class="nexus-contact-row"
            :class="{ active: room.id === resolvedPanel.roomId }"
            @click="$emit('select-room', room)"
          >
            <div>{{ room.title }}</div>
            <div v-if="room.participantCount != null" class="nexus-contact-preview">
              {{ room.participantCount }} participants
            </div>
          </li>
        </ul>
        <slot
          name="sidebar-extra"
          :panel="resolvedPanel"
          :contacts="resolvedContacts"
        />
        <div class="nexus-sidebar-footer">
          <button type="button" class="nexus-btn nexus-btn--block" @click="$emit('create-room', { panelIndex })">
            {{ resolvedLabels.newRoom }}
          </button>
        </div>
        <div v-if="pendingApprovalsCount" class="nexus-sidebar-footer">
          <span class="nexus-badge nexus-badge--warn">{{ pendingApprovalsCount }} {{ resolvedLabels.pending }}</span>
        </div>
      </aside>

      <div class="nexus-chat-panel__main">
        <slot
          name="disclosure"
          :panel="resolvedPanel"
          :contact-name="contactName"
          :contact-type="contactType"
        />

        <div
          v-if="resolvedPanel.throttle && (resolvedPanel.throttle.remainingMs || resolvedPanel.throttle.lockedUntil)"
          class="nexus-alert"
        >
          <div class="nexus-alert__title">{{ resolvedLabels.throttled }}</div>
          <div>
            {{ resolvedPanel.throttle.reason || 'Wait before sending again.' }}
            <span v-if="resolvedPanel.throttle.remainingMs"> Retry in {{ panelThrottleRemainingSec }}s.</span>
            <span v-if="lockedUntilLabel"> Locked until {{ lockedUntilLabel }}.</span>
          </div>
        </div>
        <div v-if="creditsInsufficient" class="nexus-alert">
          <div class="nexus-alert__title">{{ resolvedLabels.creditsInsufficient || 'Insufficient credits' }}</div>
          <div>
            {{ resolvedLabels.creditsInsufficientHint || 'Top up credits to continue chatting.' }}
            <slot name="credits-topup" :panel="resolvedPanel" />
          </div>
        </div>
        <div v-if="resolvedPanel.spendLimits && resolvedPanel.spendLimits.reached" class="nexus-alert">
          <div class="nexus-alert__title">{{ resolvedLabels.spendLimit }}</div>
          <div>{{ resolvedLabels.spendLimitHint }}</div>
        </div>

        <div class="nexus-chat-panel__toolbar">
          <slot
            name="toolbar"
            :panel="resolvedPanel"
            :attachment-supported="attachmentSupported"
            :call-supported="callSupported"
            :upload-in-flight="uploadInFlight"
            :pick-attachment="pickAttachment"
          >
            <button
              type="button"
              class="nexus-btn"
              :disabled="!attachmentSupported || uploadInFlight"
              @click="pickAttachment"
            >
              {{ resolvedLabels.attach }}
            </button>
            <button
              type="button"
              class="nexus-btn"
              :disabled="!callSupported"
              @click="$emit('open-call-chooser', resolvedPanel)"
            >
              {{ resolvedLabels.call }}
            </button>
          </slot>
        </div>

        <div class="nexus-chat-panel__meta">
          <button
            type="button"
            class="nexus-chat-panel__meta-btn"
            :title="resolvedLabels.usageDetails"
            @click="billingOpen = true"
          >
            <span
              v-if="usageBars.contextPct != null"
              class="nexus-chat-panel__usage-bar"
              :title="resolvedLabels.usageContextHint"
            >
              <span class="nexus-chat-panel__usage-bar-label">{{ resolvedLabels.usageContext }}</span>
              <span
                class="nexus-chat-panel__usage-bar-track"
                role="progressbar"
                :aria-valuenow="usageBars.contextPct"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="resolvedLabels.usageContextHint"
              >
                <span
                  class="nexus-chat-panel__usage-bar-fill"
                  data-nexus-usage-fill="context"
                  :style="{ width: usageBars.contextPct + '%' }"
                />
              </span>
              <span class="nexus-chat-panel__usage-bar-value">{{ usageBars.contextPct }}%</span>
              <span class="nexus-chat-panel__usage-bar-hint">{{ usageBars.contextLabel }}</span>
            </span>
            <span
              v-if="usageBars.cachePct != null"
              class="nexus-chat-panel__usage-bar"
              :title="resolvedLabels.usageCacheHint"
            >
              <span class="nexus-chat-panel__usage-bar-label">{{ resolvedLabels.usageCache }}</span>
              <span
                class="nexus-chat-panel__usage-bar-track"
                role="progressbar"
                :aria-valuenow="usageBars.cachePct"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="resolvedLabels.usageCacheHint"
              >
                <span
                  class="nexus-chat-panel__usage-bar-fill nexus-chat-panel__usage-bar-fill--cache"
                  data-nexus-usage-fill="cache"
                  :style="{ width: usageBars.cachePct + '%' }"
                />
              </span>
              <span class="nexus-chat-panel__usage-bar-value">{{ usageBars.cacheLabel }}</span>
            </span>
            <span v-if="!usageBars.hasAny" class="nexus-chat-panel__usage-bar-hint">
              {{ resolvedLabels.usageEmpty }}
            </span>
            <span v-if="showSpendChrome">
              {{ spendChromeLabel }}: {{ formatMoney(resolvedPanel.credits.usedCents, displayCurrency) }}
            </span>
          </button>
        </div>

        <div v-if="pendingAttachments.length" class="nexus-attachment-chips">
          <span
            v-for="attachment in pendingAttachments"
            :key="attachment.ref"
            class="nexus-chip"
          >
            {{ attachment.filename || attachment.ref }}
          </span>
        </div>

        <div
          v-if="resolvedPanel.activeCall && resolvedPanel.activeCall.mode !== 'browser'"
          class="nexus-voice-session"
        >
          <div class="nexus-alert__title">{{ resolvedLabels.voiceSession }}</div>
          <div>Status: {{ resolvedPanel.activeCall.status || 'connecting' }}</div>
          <div
            v-if="resolvedPanel.activeCall.mode === 'inbound' && resolvedPanel.activeCall.dialIn"
            class="nexus-muted"
          >
            <div v-if="resolvedPanel.activeCall.dialIn.phoneE164 || resolvedPanel.activeCall.dialIn.phoneDisplay">
              {{ resolvedLabels.dial }}:
              {{ resolvedPanel.activeCall.dialIn.phoneDisplay || resolvedPanel.activeCall.dialIn.phoneE164 }}
            </div>
            <div v-if="resolvedPanel.activeCall.dialIn.accessCode">
              {{ resolvedLabels.code }}: {{ resolvedPanel.activeCall.dialIn.accessCode }}
            </div>
          </div>
          <div v-else class="nexus-muted">Call: {{ resolvedPanel.activeCall.callSid }}</div>
          <button
            type="button"
            class="nexus-btn-link"
            @click="$emit('end-call', { panelIndex, call: resolvedPanel.activeCall })"
          >
            {{ resolvedLabels.endCall }}
          </button>
        </div>

        <realtime-call-panel
          v-if="resolvedPanel.activeCall && resolvedPanel.activeCall.mode === 'browser'"
          :surface="browserCallSurface"
          :minimized="false"
          mode="browser"
          @minimize="$emit('minimize-call')"
          @toggle-mute="$emit('toggle-mute')"
          @pause-resume="$emit('pause-resume')"
          @end="$emit('end-call', { panelIndex, call: resolvedPanel.activeCall })"
          @retry="$emit('retry-call', { panelIndex, call: resolvedPanel.activeCall })"
        />

        <slot name="queue" :panel="resolvedPanel" />

        <linked-sub-chat-banner
          :conversation-role="resolvedPanel.conversationRole"
          :parent-conversation-id="resolvedPanel.parentConversationId"
          :parent-title="parentConversationTitle"
          :run-id="resolvedPanel.subAgentRunId"
          :delivery="subchatDelivery"
          @open-parent="$emit('open-parent-conversation', $event)"
          @update:delivery="subchatDelivery = $event"
        />

        <sub-agents-strip
          v-if="showSubAgentsStrip"
          :runs="subAgentStripRuns"
          :can-control="true"
          @open-run="$emit('subagent-open', $event)"
          @pause-run="$emit('subagent-pause', $event)"
          @cancel-run="$emit('subagent-cancel', $event)"
          @dismiss-run="onDismissSubAgentRun"
        />

        <div ref="messagesEl" class="nexus-chat-panel__messages" @scroll="onMessageListScroll">
          <button
            v-if="showLoadOlderButton"
            type="button"
            class="nexus-load-older"
            @click="requestOlder"
          >
            {{ resolvedLabels.loadEarlier || 'Load earlier messages' }}
          </button>
          <div v-else-if="historyLoadingMore" class="nexus-history-more">
            {{ resolvedLabels.loadingEarlier || 'Loading earlier messages…' }}
          </div>
          <div class="nexus-muted nexus-messages-label">{{ resolvedLabels.messages }}</div>
          <div
            v-for="turn in resolvedPanel.turns"
            :key="turn.id"
            class="nexus-message-row"
            :class="'nexus-message-row--' + turn.role"
          >
            <div class="nexus-message-bubble" :class="turn.role">
              <div class="nexus-turn-meta">{{ turnSenderLine(turn) }}</div>
              <div v-if="turn.compaction" class="nexus-compaction">
                {{ resolvedLabels.contextCompacted }}
                <span v-if="turn.compaction.beforeTokens != null">
                  ({{ turn.compaction.beforeTokens }} → {{ turn.compaction.afterTokens }} tokens)
                </span>
              </div>
              <div v-if="turn.mentions && turn.mentions.length" class="nexus-mentions">
                <span v-for="m in turn.mentions" :key="m.id" class="nexus-chip">@{{ m.label || m.id }}</span>
              </div>
              <div class="nexus-chat-markdown" v-html="renderMarkdown(turn.text)" />
              <div v-if="turnAttachments(turn).length" class="nexus-attachment-chips">
                <span
                  v-for="attachment in turnAttachments(turn)"
                  :key="attachment.ref || attachment.filename"
                  class="nexus-chip"
                  :title="attachment.ref"
                >
                  {{ attachment.filename || attachment.ref }}
                </span>
              </div>
              <tool-call-timeline
                v-if="timelineEvents(turn).length"
                :events="timelineEvents(turn)"
                :tool-events="turn.rawToolStream || []"
                :streaming="isLiveTurn(turn)"
                :conversation-id="resolvedPanel.conversationId"
                :choice-active="isChoiceActive(turn)"
                :poll-workload="pollWorkload"
                :trigger-check-back="triggerCheckBack"
                :open-question="openQuestion"
                @approve="$emit('approve-tool', $event)"
                @revert="$emit('revert-tool', $event)"
                @choice-select="$emit('choice-select', $event)"
                @answer-question="$emit('answer-question', $event)"
                @check-back-resume="$emit('check-back-resume')"
                @subagent-pause="$emit('subagent-pause', $event)"
                @subagent-cancel="$emit('subagent-cancel', $event)"
                @subagent-open="$emit('subagent-open', $event)"
                @subagent-message="$emit('subagent-message', $event)"
                @subagent-task-toggle="$emit('subagent-task-toggle', $event)"
                @subagent-review-approval="$emit('subagent-review-approval', $event)"
              />
            </div>
            <div v-if="turn.text" class="nexus-message-actions">
              <button
                type="button"
                class="nexus-btn-link nexus-message-actions__btn"
                :title="resolvedLabels.copy"
                @click="copyMessage(turn.text)"
              >
                ⎘
              </button>
              <speak-turn-widget
                v-if="commandClient"
                :text="turn.text"
                :turn-id="turn.id"
                :command-client="commandClient"
                :agent-id="resolvedAgentId"
                :virtual-agent-id="virtualAgentId"
                :can-configure-agent="canConfigureAgent"
                :auto-speak="autoVoice && isLastAssistantTurn(turn)"
                :fallback-model-id="fallbackTtsModelId"
                :labels="resolvedLabels"
                @open-agent-voice-config="$emit('open-agent-voice-config', $event)"
              />
            </div>
            <slot name="message-actions" :turn="turn" :panel="resolvedPanel" />
          </div>
          <div v-if="resolvedPanel.streaming" class="nexus-muted">
            <span class="nexus-spin">↻</span> {{ resolvedLabels.streaming }}
          </div>
        </div>

        <group-room-leave-section
          v-if="contactType === 'group' && resolvedPanel.roomId && getRoom && leaveRoom"
          :room-id="resolvedPanel.roomId"
          :get-room="getRoom"
          :leave-room="leaveRoom"
          @left="$emit('left-room', $event)"
        />

        <div class="nexus-chat-panel__approvals">
          <pending-pause-card-widget
            v-if="pendingPause"
            :card="pendingPause"
            @resolve="$emit('resolve-pending-pause', $event)"
          />
          <slot name="data-access" :panel="resolvedPanel" />
        </div>

        <div class="nexus-chat-panel__composer">
          <slot
            name="composer"
            :draft="draft"
            :set-draft="setDraft"
            :send="send"
            :can-send="canSend"
            :disabled="isComposerDisabled"
          >
            <textarea
              :value="draft"
              class="nexus-composer-input"
              rows="2"
              :placeholder="resolvedLabels.composerPlaceholder"
              :disabled="isComposerDisabled"
              @input="onDraftInput"
              @keydown.enter.exact.prevent="send"
            />
            <div class="nexus-composer-footer">
              <span v-if="isComposerDisabled" class="nexus-warn">
                {{
                  throttled
                    ? `Throttled — ${panelThrottleRemainingSec}s`
                    : uploadInFlight
                      ? resolvedLabels.uploading
                      : ''
                }}
              </span>
              <span v-else />
              <slot
                name="composer-actions"
                :panel="resolvedPanel"
                :streaming="resolvedPanel.streaming"
              />
              <button type="button" class="nexus-btn nexus-btn--primary" :disabled="!canSend" @click="send">
                {{ resolvedLabels.send }}
              </button>
            </div>
          </slot>
        </div>
      </div>
    </div>
    <conversation-billing-popover
      :open="billingOpen"
      :command-client="commandClient"
      :conversation-id="resolvedPanel.conversationId"
      :usage="resolvedPanel.usage"
      :labels="resolvedLabels"
      @close="billingOpen = false"
      @open-cost-dashboard="$emit('open-cost-dashboard', { panel: resolvedPanel, panelIndex })"
    />
  </div>
</template>

<script>
import {
  collectSubAgentRuns,
  visibleSubAgentStripRuns,
  formatTurnSenderLine,
  resolveConversationLabel,
  UNTITLED_CONVERSATION_LABEL,
  usageBarModel,
  resolveOwnerAvatarUrl,
} from '@nexus/chat-core';
import { renderChatMarkdown } from '../markdown';
import { ToolCallTimeline, toolTimelineProps, ensureToolWidgetStyles, SubAgentsStrip, PendingPauseCardWidget } from '../tools';
import GroupRoomLeaveSection from './GroupRoomLeaveSection.vue';
import RealtimeCallPanel from '../voice/RealtimeCallPanel.vue';
import LinkedSubChatBanner from './LinkedSubChatBanner.vue';
import SpeakTurnWidget from './SpeakTurnWidget.vue';
import ConversationBillingPopover from './ConversationBillingPopover.vue';
import { DEFAULT_PANEL_LABELS, formatMoneyMinor, spendLabelForCurrency } from './labels';

function emptyPanel() {
  return {
    id: 'embed',
    contactId: null,
    roomId: null,
    turns: [],
    streaming: false,
    unreadCount: 0,
    conversationId: null,
    activeCall: null,
    throttle: null,
    spendLimits: null,
    credits: null,
    usage: null,
    queuedMessages: [],
    conversationRole: null,
    parentConversationId: null,
    subAgentRunId: null,
  };
}

/** 1:1 rooms present as a DM (asset agent → agent) until a third participant joins. */
function roomPresentation(room) {
  const count = Number(room && room.participantCount);
  if (Number.isFinite(count) && count > 2) return 'group';
  const agents = room && room.assetAgents;
  const assetIds = room && room.assetIds;
  const hasAsset =
    (Array.isArray(agents) && agents.some((row) => row && row.assetId)) ||
    (Array.isArray(assetIds) && assetIds.length > 0);
  if (hasAsset || (room && room.type === 'asset_agent')) return 'agent';
  return 'user';
}

export default {
  name: 'NexusChatPanel',
  components: {
    ToolCallTimeline,
    PendingPauseCardWidget,
    GroupRoomLeaveSection,
    RealtimeCallPanel,
    SubAgentsStrip,
    LinkedSubChatBanner,
    SpeakTurnWidget,
    ConversationBillingPopover,
  },
  props: {
    /** Optional chat-core controller — embed mode binds panel state from subscribe(). */
    chat: { type: Object, default: null },
    panel: { type: Object, default: null },
    panelIndex: { type: Number, default: 0 },
    contacts: { type: Array, default: () => [] },
    rooms: { type: Array, default: () => [] },
    collapsed: { type: Boolean, default: false },
    sidebarOpen: { type: Boolean, default: true },
    pendingApprovalsCount: { type: Number, default: 0 },
    getRoom: { type: Function, default: null },
    leaveRoom: { type: Function, default: null },
    pollWorkload: { type: Function, default: null },
    triggerCheckBack: { type: Function, default: null },
    uploadAttachment: { type: Function, default: null },
    labels: { type: Object, default: () => ({}) },
    throttledExternal: { type: Boolean, default: false },
    throttleRemainingMs: { type: Number, default: 0 },
    /** When chat is set, send via chat.sendMessage (embed mode). */
    autoSend: { type: Boolean, default: true },
    /** Session rows used to resolve parent conversation title in subagent chats. */
    sessions: { type: Array, default: () => [] },
    /** Host fallback for the second image when the server sent no picture. */
    ownerAvatarUrl: { type: String, default: '' },
    /** Server ownerAttribution for the open conversation. */
    ownerAttribution: { type: Object, default: null },
    viewerUserId: { type: String, default: null },
    autoVoice: { type: Boolean, default: false },
    commandClient: { type: Object, default: null },
    canConfigureAgent: { type: Boolean, default: false },
    agentId: { type: String, default: null },
    virtualAgentId: { type: String, default: null },
    fallbackTtsModelId: { type: String, default: null },
    /**
     * The conversation's open `ask_user_choice` question (from
     * `anx.communicate.conversations.get`). The question widget renders it
     * typed and emits `answer-question`; the host submits the structured answer.
     */
    openQuestion: { type: Object, default: null },
    /**
     * Active pending-pause card (client tool approval, plan-mode write approval,
     * or mode-switch approval). `PendingPauseCardWidget` renders it and emits
     * `resolve`; the host forwards it to `chat.resolveApproval` /
     * `chat.resolveModeSwitch` / for a `client_tool` card
     * `chat.approveClientTool` (runs the handler, resumes with its real result)
     * and `chat.answerClientToolPause`.
     */
    pendingPause: { type: Object, default: null },
    /**
     * History paging. `pageSize` is advisory (the host requests it).
     * `loadMore: 'scroll'` fetches when the list nears the top; `'button'` shows
     * "Load earlier messages" and does not auto-fetch.
     */
    history: {
      type: Object,
      default: () => ({ pageSize: 20, loadMore: 'scroll' }),
    },
  },
  data() {
    return {
      draft: '',
      pendingAttachments: [],
      uploadInFlight: false,
      embedState: null,
      embedUnsubscribe: null,
      subchatDelivery: 'queue',
      billingOpen: false,
      dismissedSubAgentIds: [],
      /** Scroll anchor captured before a load-older so the viewport does not jump. */
      historyAnchor: null,
      historyAnchorPending: false,
    };
  },
  computed: {
    resolvedLabels() {
      return { ...DEFAULT_PANEL_LABELS, ...(this.labels || {}) };
    },
    subAgentStripRuns() {
      return visibleSubAgentStripRuns(
        collectSubAgentRuns(this.resolvedPanel?.turns || []),
        this.dismissedSubAgentIds,
      );
    },
    isSubagentConversation() {
      const panel = this.resolvedPanel || {};
      return panel.conversationRole === 'subagent' || Boolean(panel.parentConversationId);
    },
    showSubAgentsStrip() {
      return !this.isSubagentConversation && this.subAgentStripRuns.length > 0;
    },
    parentConversationTitle() {
      const parentId = this.resolvedPanel?.parentConversationId;
      if (!parentId) return null;
      const hit = (this.sessions || []).find(
        (row) => row && (row.conversationId === parentId || row.id === parentId),
      );
      if (!hit) return null;
      // Shared precedence so a parent row never surfaces a raw conversation id
      // as its name (the region resolves `displayTitle` for exactly that).
      const label = resolveConversationLabel(hit);
      return label === UNTITLED_CONVERSATION_LABEL ? null : label;
    },
    panelFromChat() {
      if (!this.chat) return null;
      const state = this.embedState || (this.chat.getState && this.chat.getState()) || {};
      return {
        ...emptyPanel(),
        contactId: state.selectedContactId || state.contactId || null,
        roomId: state.selectedRoomId || state.roomId || null,
        turns: state.turns || state.messages || [],
        streaming: !!state.streaming,
        conversationId: state.conversationId || null,
        unreadCount: state.unreadCount || 0,
        usage: state.usage || null,
        credits: state.credits || null,
        throttle: state.throttle || null,
        spendLimits: state.spendLimits || null,
        activeCall: state.activeCall || null,
        queuedMessages: state.queuedMessages || [],
        aiDisclosure: state.aiDisclosure || null,
        // History paging metadata mirrors chat-core so the scroller and the
        // panel agree on whether older turns exist and a fetch is in flight.
        historyHasMore: !!(state.history && state.history.hasMore),
        historyOldest: (state.history && state.history.oldest) || null,
        historyLoadingMore: !!(state.history && state.history.loadingMore),
      };
    },
    resolvedPanel() {
      return this.panel || this.panelFromChat || emptyPanel();
    },
    historyLoadingMore() {
      return !!this.resolvedPanel?.historyLoadingMore;
    },
    showLoadOlderButton() {
      const mode = (this.history && this.history.loadMore) || 'scroll';
      return mode === 'button' && !!this.resolvedPanel?.historyHasMore && !this.resolvedPanel?.historyLoading;
    },
    resolvedContacts() {
      if (this.contacts && this.contacts.length) return this.contacts;
      if (this.chat && this.chat.getState) {
        return (this.embedState || this.chat.getState()).contacts || [];
      }
      return [];
    },
    contactRecord() {
      return this.resolvedContacts.find((x) => x.id === this.resolvedPanel.contactId) || null;
    },
    resolvedOwnerAvatarUrl() {
      return resolveOwnerAvatarUrl({
        ownerAttribution: this.ownerAttribution,
        fallbackUrl: this.ownerAvatarUrl,
      }) || '';
    },
    contactAvatarUrl() {
      const contact = this.contactRecord;
      const url = contact && typeof contact.avatarUrl === 'string' ? contact.avatarUrl.trim() : '';
      return url;
    },
    contactName() {
      const room = (this.rooms || []).find(
        (entry) => entry.id === this.resolvedPanel.roomId || entry.id === this.resolvedPanel.contactId,
      );
      // Shared precedence: the resolved room title, the contact name, the
      // region's `displayTitle`, then a neutral literal. A raw id is never a
      // label (the region resolves `displayTitle` instead of exposing
      // `1792316062792-nm26u6zve`), so the id falls through to 'Chat'.
      const label = resolveConversationLabel({
        displayTitle: this.resolvedPanel.displayTitle,
        title: (room && room.title) || this.resolvedPanel.title,
        name: this.contactRecord && this.contactRecord.name,
        agentName: this.resolvedPanel.agentName,
        conversationId: this.resolvedPanel.contactId,
      });
      return label === UNTITLED_CONVERSATION_LABEL ? 'Chat' : label;
    },
    activeRoom() {
      const roomId = this.resolvedPanel.roomId;
      if (!roomId) return null;
      return (this.rooms || []).find(
        (entry) => entry && (entry.id === roomId || entry.roomId === roomId),
      ) || null;
    },
    contactType() {
      if (this.resolvedPanel.roomId) return roomPresentation(this.activeRoom);
      const raw = (this.contactRecord && this.contactRecord.type) || null;
      if (raw === 'asset_agent') return 'agent';
      return raw;
    },
    throttled() {
      const t = this.resolvedPanel.throttle;
      return (
        this.throttledExternal ||
        Boolean(t && (t.remainingMs || t.lockedUntil || t.retryAfterMs))
      );
    },
    panelThrottleRemainingSec() {
      const t = this.resolvedPanel.throttle;
      let ms = (t && t.remainingMs) || this.throttleRemainingMs || 0;
      if ((!ms || ms <= 0) && t && t.lockedUntil) {
        const until = Date.parse(t.lockedUntil);
        if (Number.isFinite(until)) ms = Math.max(0, until - Date.now());
      }
      return Math.ceil(ms / 1000);
    },
    lockedUntilLabel() {
      const raw = this.resolvedPanel.throttle && this.resolvedPanel.throttle.lockedUntil;
      if (!raw) return '';
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return String(raw);
      return d.toLocaleString();
    },
    creditsInsufficient() {
      const c = this.resolvedPanel.credits;
      if (!c) return false;
      if (typeof c.availableCents === 'number' && c.availableCents <= 0) return true;
      const reason = String((this.resolvedPanel.throttle && this.resolvedPanel.throttle.reason) || '').toLowerCase();
      return reason.includes('insufficient') && reason.includes('credit');
    },
    isComposerDisabled() {
      return (
        this.throttled ||
        this.creditsInsufficient ||
        this.resolvedPanel.streaming ||
        this.uploadInFlight
      );
    },
    canSend() {
      return (this.draft.trim().length > 0 || this.pendingAttachments.length > 0) && !this.isComposerDisabled;
    },
    /**
     * Dual context/cache bar model. The old `Usage: N tok /M €x` line repeated
     * money the billing popover already owns and showed nothing about prompt
     * caching, so the chrome now renders these two progress bars instead.
     */
    usageBars() {
      return usageBarModel(this.resolvedPanel.usage || null);
    },
    displayCurrency() {
      return (
        (this.resolvedPanel.usage && this.resolvedPanel.usage.displayCurrency) ||
        (this.resolvedPanel.credits && this.resolvedPanel.credits.displayCurrency) ||
        null
      );
    },
    spendChromeLabel() {
      return spendLabelForCurrency(this.displayCurrency, {
        cost: this.resolvedLabels.cost,
        credits: this.resolvedLabels.credits,
      });
    },
    showSpendChrome() {
      const credits = this.resolvedPanel.credits;
      if (!credits || credits.usedCents == null) return false;
      const mode =
        (this.resolvedPanel.usage && this.resolvedPanel.usage.billingMode) ||
        credits.billingMode ||
        null;
      // BYOK: spend is shown on the Usage line as money; hide redundant "Credits: 0.00 cr".
      if (mode === 'byok' && !this.displayCurrency && Number(credits.usedCents) === 0) {
        return false;
      }
      if (mode === 'byok' && this.displayCurrency) {
        // Show Cost line when we have real tracked money.
        return Number(credits.usedCents) > 0 || Boolean(this.displayCurrency);
      }
      return true;
    },
    attachmentSupported() {
      return Boolean(this.uploadAttachment || (this.chat && this.chat.uploadAttachment));
    },
    callSupported() {
      return this.contactType === 'agent' && Boolean(this.contactRecord && this.contactRecord.agentId);
    },
    resolvedAgentId() {
      return (
        this.agentId ||
        (this.contactRecord && (this.contactRecord.agentId || this.contactRecord.id)) ||
        null
      );
    },
    browserCallSurface() {
      const call = this.resolvedPanel.activeCall || {};
      return {
        status: call.status || 'connecting',
        elapsedSec: call.elapsedSec || 0,
        muted: !!call.muted,
        paused: !!call.paused,
        errorMessage: call.errorMessage || null,
        agentId: call.agentId || null,
        callSid: call.callSid || null,
        mode: call.mode || 'browser',
      };
    },
  },
  watch: {
    'resolvedPanel.turns'() {
      // After an older page lands, keep the message the reader was on in place
      // by shifting scrollTop by exactly the height the new turns added.
      if (!this.historyAnchorPending || !this.historyAnchor) return;
      this.historyAnchorPending = false;
      const anchor = this.historyAnchor;
      this.historyAnchor = null;
      this.$nextTick(() => {
        const el = this.messageListEl();
        if (!el) return;
        const delta = el.scrollHeight - anchor.height;
        if (delta > 0) el.scrollTop = anchor.top + delta;
      });
    },
    'resolvedPanel.conversationId'() {
      this.dismissedSubAgentIds = [];
    },
    chat: {
      immediate: true,
      handler(chat) {
        if (this.embedUnsubscribe) {
          this.embedUnsubscribe();
          this.embedUnsubscribe = null;
        }
        if (!chat || typeof chat.subscribe !== 'function') return;
        this.embedState = chat.getState ? chat.getState() : null;
        this.embedUnsubscribe = chat.subscribe((state) => {
          this.embedState = state;
        });
        if (typeof chat.loadContacts === 'function') {
          void chat.loadContacts();
        }
      },
    },
  },
  created() {
    ensureToolWidgetStyles();
  },
  beforeUnmount() {
    if (this.embedUnsubscribe) this.embedUnsubscribe();
  },
  methods: {
    onDismissSubAgentRun(ev) {
      const id = String(ev?.id || ev?.runId || '').trim();
      if (!id) return;
      if (this.dismissedSubAgentIds.includes(id)) return;
      this.dismissedSubAgentIds = [...this.dismissedSubAgentIds, id];
    },
    messageListEl() {
      return this.$refs.messagesEl || null;
    },
    /** Scroll-up near the top pulls the previous page (scroll-anchored). */
    onMessageListScroll() {
      const el = this.messageListEl();
      if (!el) return;
      const mode = (this.history && this.history.loadMore) || 'scroll';
      if (mode !== 'scroll') return;
      if (el.scrollTop > 80) return;
      this.requestOlder();
    },
    requestOlder() {
      const panel = this.resolvedPanel || {};
      if (panel.historyLoading || panel.historyLoadingMore || !panel.historyHasMore) return;
      const el = this.messageListEl();
      if (el) this.historyAnchor = { height: el.scrollHeight, top: el.scrollTop };
      this.historyAnchorPending = true;
      this.$emit('load-older', panel);
    },
    setDraft(value) {
      this.draft = value == null ? '' : String(value);
    },
    onDraftInput(event) {
      this.draft = event.target.value;
    },
    renderMarkdown(text) {
      return renderChatMarkdown(text);
    },
    turnAttachments(turn) {
      return Array.isArray(turn && turn.attachments) ? turn.attachments : [];
    },
    timelineEvents(turn) {
      return toolTimelineProps((turn && turn.toolEvents) || []);
    },
    /**
     * Liveness is per-turn: only the turn currently receiving stream deltas is
     * "live". The panel-wide `streaming` flag flipped historical timelines into
     * live-strip mode while any agent worked, expanding their tool rows instead of
     * showing the compact finished summary.
     */
    isLiveTurn(turn) {
      if (!this.resolvedPanel.streaming || !turn) return false;
      const turns = this.resolvedPanel.turns || [];
      const last = turns[turns.length - 1];
      return !!last && last.id === turn.id;
    },
    isChoiceActive(turn) {
      if (!turn || this.resolvedPanel.streaming) return false;
      const turns = this.resolvedPanel.turns || [];
      const last = turns[turns.length - 1];
      if (!last || last.id !== turn.id) return false;
      return (turn.toolEvents || []).some(
        (ev) =>
          ev.tool === 'ask_user_choice' &&
          ev.status !== 'error' &&
          ev.status !== 'reverted',
      );
    },
    async pickAttachment() {
      const uploader = this.uploadAttachment || (this.chat && this.chat.uploadAttachment);
      if (!uploader || this.uploadInFlight) return;
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,audio/*,text/*,application/json';
      input.onchange = async () => {
        const file = input.files && input.files[0] ? input.files[0] : null;
        if (!file) return;
        this.uploadInFlight = true;
        try {
          const uploaded = await uploader(file);
          const descriptor = (uploaded && uploaded.descriptor) || {
            kind: 'entity',
            entityType: 'conversation_attachment',
            ref: (uploaded && (uploaded.fileId || uploaded.id)) || null,
            mimeType: (uploaded && uploaded.mimeType) || file.type,
            filename: (uploaded && uploaded.filename) || file.name,
          };
          if (!descriptor.ref) throw new Error('Upload did not return a region fileId');
          this.pendingAttachments.push(descriptor);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn('chat attachment upload failed', err);
          this.$emit('attachment-error', err);
        } finally {
          this.uploadInFlight = false;
        }
      };
      input.click();
    },
    async send() {
      if (!this.canSend) return;
      const payload = {
        text: this.draft.trim(),
        panelIndex: this.panelIndex,
        attachments: this.pendingAttachments.slice(),
      };
      this.draft = '';
      this.pendingAttachments = [];
      if (this.autoSend && this.chat && typeof this.chat.sendMessage === 'function') {
        await this.chat.sendMessage(payload.text, {
          contactId: this.resolvedPanel.contactId || undefined,
          roomId: this.resolvedPanel.roomId || undefined,
          attachments: payload.attachments,
        });
        this.$emit('send', payload);
        return;
      }
      this.$emit('send', payload);
    },
    copyMessage(text) {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      this.$emit('copy-message', text);
    },
    turnSenderLine(turn) {
      const participants = this.resolvedPanel.presence || this.resolvedPanel.participants || [];
      const participantNames = {};
      if (Array.isArray(participants)) {
        participants.forEach((p) => {
          const id = p && (p.userId || p.id || p.participantId);
          const name = p && (p.displayName || p.name || p.nickname);
          if (id && name) participantNames[String(id)] = String(name);
        });
      }
      return formatTurnSenderLine(turn || {}, {
        viewerUserId: this.viewerUserId,
        contactName: this.contactName,
        participantNames,
        youLabel: this.resolvedLabels.you,
        assistantLabel: this.resolvedLabels.assistant,
        systemLabel: this.resolvedLabels.system,
        unknownLabel: this.resolvedLabels.unknown,
      });
    },
    formatMoney(minor, currency) {
      return formatMoneyMinor(minor, currency != null ? currency : this.displayCurrency);
    },
    isLastAssistantTurn(turn) {
      if (!turn || turn.role !== 'assistant') return false;
      const turns = this.resolvedPanel.turns || [];
      for (let i = turns.length - 1; i >= 0; i -= 1) {
        if (turns[i] && turns[i].role === 'assistant' && turns[i].text) {
          return turns[i].id === turn.id;
        }
      }
      return false;
    },
  },
};
</script>

<style scoped>
.nexus-chat-panel {
  width: 420px;
  max-height: 620px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  background: #fff;
  border: 1px solid #e9ecef;
  border-radius: 8px;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.08);
  font-family: inherit;
  font-size: 13px;
}
.nexus-chat-panel.collapsed {
  max-height: none;
}
.nexus-chat-panel__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 10px;
  border-bottom: 1px solid #e9ecef;
}
.nexus-chat-panel__avatar-stack {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.nexus-chat-panel__owner-logo {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  margin-right: -11px;
  background: #f4f3ef;
}
.nexus-chat-panel__avatar {
  position: relative;
  z-index: 1;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  box-shadow: 0 0 0 2px #fff;
}
.nexus-chat-panel__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.nexus-chat-panel__header-left,
.nexus-chat-panel__header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nexus-chat-panel__title {
  font-weight: 700;
}
.nexus-chat-panel__body {
  display: flex;
  min-height: 320px;
  max-height: 560px;
}
.nexus-chat-panel__sidebar {
  width: 130px;
  flex-shrink: 0;
  overflow-y: auto;
  border-right: 1px solid #e9ecef;
}
.nexus-sidebar-title {
  padding: 6px 8px;
  font-size: 11px;
  font-weight: 700;
  color: #6c757d;
  text-transform: uppercase;
}
.nexus-contacts-list {
  list-style: none;
  margin: 0 0 8px;
  padding: 0;
}
.nexus-contact-row {
  padding: 8px;
  cursor: pointer;
}
.nexus-contact-row:hover,
.nexus-contact-row.active {
  background: #f5f5f5;
}
.nexus-contact-row__top {
  display: flex;
  justify-content: space-between;
  gap: 4px;
}
.nexus-contact-preview {
  color: #6c757d;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nexus-sidebar-footer {
  padding: 4px 8px;
}
.nexus-chat-panel__main {
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
  min-width: 0;
}
.nexus-chat-panel__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 6px 8px;
  border-bottom: 1px solid #e9ecef;
}
.nexus-chat-panel__meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 8px;
  border-bottom: 1px solid #e9ecef;
  color: #6c757d;
  font-size: 12px;
}
.nexus-chat-panel__meta-btn {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
/* Dual context / prompt-cache bars (chat-core `usageBarModel`). */
.nexus-chat-panel__usage-bar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}
.nexus-chat-panel__usage-bar-label {
  opacity: 0.75;
}
.nexus-chat-panel__usage-bar-track {
  display: inline-block;
  width: 56px;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.12);
}
.nexus-chat-panel__usage-bar-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: #51cbce;
  transition: width 160ms ease;
}
.nexus-chat-panel__usage-bar-fill--cache {
  background: #6bd098;
}
.nexus-chat-panel__usage-bar-value {
  min-width: 28px;
  text-align: right;
  font-weight: 600;
}
.nexus-chat-panel__usage-bar-hint {
  opacity: 0.65;
}
.nexus-chat-panel__messages {
  flex: 1;
  overflow-y: auto;
  min-height: 120px;
  padding: 8px;
}
.nexus-messages-label {
  margin-bottom: 8px;
}
.nexus-load-older {
  display: block;
  width: 100%;
  margin: 0 0 8px;
  padding: 4px 8px;
  font-size: 11px;
  color: var(--nexus-muted, #6c757d);
  background: transparent;
  border: 1px solid var(--nexus-border, #dee2e6);
  border-radius: 4px;
  cursor: pointer;
}
.nexus-history-more {
  margin-bottom: 8px;
  font-size: 11px;
  text-align: center;
  color: var(--nexus-muted, #6c757d);
}
.nexus-message-row {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin-bottom: 8px;
}
.nexus-message-row--user {
  justify-content: flex-end;
}
.nexus-message-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
  flex-shrink: 0;
  padding-top: 0.15rem;
}
.nexus-message-actions__btn {
  font-size: 0.85rem;
  line-height: 1;
  padding: 0.15rem;
  min-width: 1.4rem;
}
.nexus-message-bubble {
  padding: 6px 10px;
  border-radius: 10px;
  max-width: 85%;
}
.nexus-turn-meta {
  font-size: 11px;
  line-height: 1.2;
  opacity: 0.72;
  margin-bottom: 2px;
  user-select: text;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.nexus-message-bubble.user .nexus-turn-meta {
  opacity: 0.85;
}
.nexus-message-bubble.user {
  background: #51cbce;
  color: #fff;
  margin-left: auto;
}
.nexus-message-bubble.assistant {
  background: #f0f0f0;
}
.nexus-message-bubble.system {
  background: #fff3cd;
  font-style: italic;
}
.nexus-chat-panel__approvals {
  flex-shrink: 0;
  min-width: 0;
  max-height: 46%;
  overflow-x: hidden;
  overflow-y: auto;
}
.nexus-chat-panel__approvals:empty {
  display: none;
}
.nexus-chat-panel__composer {
  border-top: 1px solid #e9ecef;
  padding: 8px;
}
.nexus-composer-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #ced4da;
  border-radius: 6px;
  padding: 6px 8px;
  font: inherit;
  resize: vertical;
}
.nexus-composer-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 6px;
}
.nexus-attachment-chips,
.nexus-mentions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}
.nexus-voice-session {
  padding: 6px 8px;
  border-bottom: 1px solid #e9ecef;
  font-size: 12px;
}
.nexus-alert {
  padding: 8px;
  background: #fff3cd;
  border-bottom: 1px solid #ffeeba;
  font-size: 12px;
}
.nexus-alert__title {
  font-weight: 700;
}
.nexus-badge {
  display: inline-block;
  background: #51cbce;
  color: #fff;
  border-radius: 999px;
  padding: 1px 6px;
  font-size: 11px;
}
.nexus-badge--warn {
  background: #ffc107;
  color: #212529;
}
.nexus-chip {
  display: inline-block;
  background: #f8f9fa;
  border: 1px solid #e9ecef;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
}
.nexus-btn {
  border: 1px solid #ced4da;
  background: #fff;
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.nexus-btn--primary {
  background: #51cbce;
  border-color: #51cbce;
  color: #fff;
}
.nexus-btn--block {
  width: 100%;
}
.nexus-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.nexus-btn-link {
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  font-size: 14px;
  line-height: 1;
}
.nexus-btn-link--danger {
  color: #dc3545;
}
.nexus-muted {
  color: #6c757d;
  font-size: 12px;
}
.nexus-warn {
  color: #856404;
  font-size: 12px;
}
.nexus-compaction {
  color: #6c757d;
  font-size: 11px;
  margin-bottom: 4px;
}
.nexus-spin {
  display: inline-block;
  animation: nexus-spin 1s linear infinite;
}
@keyframes nexus-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
