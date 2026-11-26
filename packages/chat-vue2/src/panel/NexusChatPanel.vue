<template>
  <div
    class="nexus-chat-panel"
    :class="{ collapsed: collapsed, 'nexus-chat-panel--dragover': dragOver }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div
      v-if="dragOver"
      class="nexus-drop-overlay"
      aria-hidden="true"
    >
      <div class="nexus-drop-overlay__inner">{{ resolvedLabels.dropFiles }}</div>
    </div>
    <div
      class="nexus-chat-panel__header"
      :class="{ 'nexus-chat-panel__header--draggable': headerDraggable }"
      @pointerdown="onHeaderPointerDown"
    >
      <div class="nexus-chat-panel__header-left">
          <button
          v-if="!showEmptyStarter"
          type="button"
          class="nexus-chat-panel__identity"
          :title="contactName"
          @click.stop="$emit('open-details')"
        >
          <div class="nexus-chat-panel__avatar-stack" aria-hidden="true">
            <img
              v-if="resolvedOwnerAvatarUrl"
              :key="resolvedOwnerAvatarUrl"
              class="nexus-chat-panel__owner-logo"
              :src="resolvedOwnerAvatarUrl"
              alt=""
            />
            <div class="nexus-chat-panel__avatar">
              <img
                v-if="contactAvatarUrl && !avatarImgFailed"
                :key="avatarImgKey"
                :src="contactAvatarUrl"
                alt=""
                @error="avatarImgFailed = true"
              />
              <span v-else>{{ contactInitials }}</span>
              <span
                v-if="contactType === 'agent'"
                class="nexus-chat-panel__avatar-badge nexus-chat-panel__avatar-badge--ai"
              >AI</span>
              <span
                v-else-if="contactType === 'group'"
                class="nexus-chat-panel__avatar-badge nexus-chat-panel__avatar-badge--group"
              >G</span>
            </div>
          </div>
          <div class="nexus-chat-panel__header-titles">
            <span class="nexus-chat-panel__title">{{ contactName }}</span>
            <span v-if="contactTypeBadge" class="nexus-chat-panel__type-badge">{{ contactTypeBadge }}</span>
          </div>
        </button>
        <span v-if="resolvedPanel.unreadCount" class="nexus-badge">{{ resolvedPanel.unreadCount }}</span>
      </div>
      <!--
        Explicit drag band. The identity control and the action cluster cover
        nearly the whole header, so relying on leftover whitespace left the
        window practically immovable. This band claims the slack space and is
        always grabbable; buttons keep their own clicks.
      -->
      <div
        v-if="headerDraggable"
        class="nexus-chat-panel__drag-band"
        title="Drag to move"
        @pointerdown.stop.prevent="onDragBandPointerDown"
      >
        <span class="nexus-chat-panel__drag-grip" />
      </div>
      <div class="nexus-chat-panel__header-actions" @pointerdown.stop>
        <slot
          name="header-actions"
          :mode-transition="modeTransitionState"
          :start-mode-transition="startModeTransition"
          :cancel-mode-transition="cancelModeTransition"
        />
        <button
          v-if="showDefaultContextButton"
          type="button"
          class="nexus-btn-link"
          title="Context"
          @click="$emit('toggle-context')"
        >
          ◉
        </button>
        <button
          v-if="listMode === 'drawer'"
          type="button"
          class="nexus-btn-link"
          :aria-expanded="drawerOpen ? 'true' : 'false'"
          title="Past conversations"
          @click="drawerOpen = !drawerOpen"
        >
          Past conversations
        </button>
        <button
          v-else-if="listMode !== 'hidden'"
          type="button"
          class="nexus-btn-link"
          :title="sidebarOpen ? 'Hide sidebar' : 'Show sidebar'"
          @click="$emit('toggle-sidebar')"
        >
          {{ sidebarOpen ? '◫' : '◻' }}
        </button>
        <button
          v-if="showSplitButton"
          type="button"
          class="nexus-btn-link nexus-btn-link--split"
          :class="{ 'is-active': windowMode === 'split' }"
          :title="splitButtonTitle"
          @click="$emit('toggle-split')"
        >
          <span class="nexus-split-icon" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="nexus-btn-link"
          :title="resolvedLabels.minimize || 'Minimize'"
          @click="$emit('toggle-collapse')"
        >
          {{ collapsed ? '▴' : '▾' }}
        </button>
        <button type="button" class="nexus-btn-link nexus-btn-link--danger" @click="$emit('close')">
          ×
        </button>
      </div>
    </div>

    <div v-show="!collapsed" class="nexus-chat-panel__body">
      <aside v-if="listVisible" class="nexus-chat-panel__sidebar" :class="{ 'nexus-chat-panel__sidebar--drawer': listMode === 'drawer' }">
        <slot
          name="sidebar-main"
          :panel="resolvedPanel"
          :contacts="resolvedContacts"
          :rooms="rooms"
        >
          <div class="nexus-sidebar-title">{{ resolvedLabels.contacts }}</div>
          <ul class="nexus-contacts-list">
            <li
              v-for="c in listedContacts"
              :key="c.id"
              class="nexus-contact-row"
              :class="{ active: c.id === resolvedPanel.contactId, 'nexus-contact-row--highlight': contactHighlighted(c) }"
              @click="openListedContact(c)"
            >
              <div class="nexus-contact-row__top">
                <span>{{ c.name }}</span>
                <span v-if="c.unreadCount" class="nexus-badge">{{ c.unreadCount }}</span>
              </div>
              <div v-if="c.lastMessagePreview" class="nexus-contact-preview">{{ c.lastMessagePreview }}</div>
            </li>
          </ul>
          <div v-if="listMode !== 'drawer' && rooms.length" class="nexus-sidebar-title">{{ resolvedLabels.rooms }}</div>
          <ul v-if="listMode !== 'drawer' && rooms.length" class="nexus-contacts-list">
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
        </slot>
        <slot
          name="sidebar-extra"
          :panel="resolvedPanel"
          :contacts="resolvedContacts"
        />
        <session-summary-chips
          v-if="resolvedPanel.conversationId"
          :conversation-id="resolvedPanel.conversationId"
          :get-summary="summaryGetter"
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
        <div v-if="showBillingIssueSlot" class="nexus-billing-issue-slot">
          <slot name="credits-topup" :panel="resolvedPanel" :issue="resolvedPanel.billingIssue" />
        </div>
        <div v-else-if="creditsInsufficient" class="nexus-alert">
          <div class="nexus-alert__title">{{ resolvedLabels.creditsInsufficient || 'Insufficient credits' }}</div>
          <div>
            {{ resolvedLabels.creditsInsufficientHint || 'Top up credits to continue chatting.' }}
            <slot name="credits-topup" :panel="resolvedPanel" />
          </div>
        </div>
        <div
          v-if="resolvedPanel.spendLimits && resolvedPanel.spendLimits.reached && !showBillingIssueSlot"
          class="nexus-alert"
        >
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
            :can-add-more="canAddMore"
            :pick-attachment="pickAttachment"
          >
            <button
              type="button"
              class="nexus-btn"
              :disabled="!attachmentSupported || !canAddMore"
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
          <div class="nexus-chat-panel__meta-left">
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
                @click.stop="openContextFromBars"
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
                @click.stop="openContextFromBars"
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
          <div class="nexus-chat-panel__meta-extra">
            <slot name="meta-extra" :panel="resolvedPanel" />
          </div>
          <span v-if="modeBadgeVisible" class="nexus-mode-badge">
            <span class="nexus-mode-badge__label">{{ resolvedLabels.mode }}</span>
            <span v-if="modeTransitionState.phase === 'transitioning'" class="nexus-mode-transition">
              <span class="nexus-mode-transition__ring" style="width: 14px; height: 14px;">
                <svg width="14" height="14" class="nexus-mode-transition__svg">
                  <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="2" class="nexus-checkback__track" />
                  <circle
                    cx="7"
                    cy="7"
                    r="5.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    class="nexus-mode-transition__progress"
                    :stroke-dasharray="modeRingCircumference"
                    :stroke-dashoffset="modeRingDashOffset"
                  />
                </svg>
              </span>
              <span class="nexus-mode-transition__labels">
                <span class="nexus-mode-transition__from">{{ modeLabelFor(modeTransitionState.from) }}</span>
                <span class="nexus-mode-transition__arrow">→</span>
                <span class="nexus-mode-transition__to">{{ modeLabelFor(modeTransitionState.to) }}</span>
                <span class="nexus-mode-transition__countdown">{{ modeTransitionCountdown }}</span>
              </span>
            </span>
            <span v-else>{{ modeLabelFor(resolvedPanel.chatMode) }}</span>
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

        <!-- Part D item 29 — call banner while voice utterances stream into the chat. -->
        <div
          v-if="callBanner.visible"
          class="nexus-call-banner"
          role="status"
        >
          <span class="nexus-call-banner__dot" aria-hidden="true" />
          <span class="nexus-call-banner__label">{{ callBanner.label }}</span>
          <span v-if="callBanner.elapsedSec != null" class="nexus-call-banner__elapsed">
            {{ formatCallDuration(callBanner.elapsedSec) }}
          </span>
          <span v-if="callParticipantLabel" class="nexus-call-banner__who">{{ callParticipantLabel }}</span>
          <span class="nexus-call-banner__spacer" />
          <span v-if="callBanner.chatVisible" class="nexus-call-banner__chip">
            {{ resolvedLabels.callInChat || 'in this chat' }}
          </span>
          <button
            v-if="callBanner.controlsVisible"
            type="button"
            class="nexus-btn-link nexus-call-banner__control"
            @click="$emit('toggle-mute')"
          >
            {{ browserCallSurface.muted ? (resolvedLabels.unmute || 'Unmute') : (resolvedLabels.muteCall || 'Mute') }}
          </button>
          <button
            v-if="callBanner.controlsVisible"
            type="button"
            class="nexus-btn-link nexus-call-banner__control"
            @click="$emit('end-call', { panelIndex, call: resolvedPanel.activeCall })"
          >
            {{ resolvedLabels.endCall }}
          </button>
        </div>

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

        <!-- Plan Part C5 — read-only permission summary (opt-in; never grants). -->
        <permission-summary-card
          v-if="permissionSummaryResolved"
          class="nexus-chat-panel__permissions"
          v-bind="permissionSummary"
          compact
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

        <!-- Plan Part C9 — "working on" strip: live AgentRuns + open ledger items. -->
        <working-on-strip
          v-if="workingOnRuns.length || workingOnLedgerItems.length"
          class="nexus-chat-panel__working-on"
          :runs="workingOnRuns"
          :ledger="workingOnLedgerItems"
          @select="$emit('working-on-select', $event)"
        />

        <div
          ref="messagesEl"
          class="nexus-chat-panel__messages"
          @scroll="onMessageListScroll"
        >
          <div ref="messagesContentEl">
          <slot name="before-messages" :panel="resolvedPanel" />
          <div v-if="historyLoading" class="nexus-history-skeleton" aria-busy="true">
            <span /><span /><span />
          </div>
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
          <slot v-if="showEmptyStarter" name="empty" :panel="resolvedPanel" />
          <div class="nexus-muted nexus-messages-label">{{ resolvedLabels.messages }}</div>
          <div
            v-for="turn in resolvedPanel.turns"
            :key="turn.id"
            class="nexus-message-row"
            :class="'nexus-message-row--' + turn.role"
          >
            <div class="nexus-message-bubble" :class="turn.role">
              <div class="nexus-turn-meta">
                <span v-if="turnIsVoice(turn)" class="nexus-turn-meta__mic" :title="resolvedLabels.voiceUtterance || 'Spoken in a call'">🎙</span>
                {{ turnSenderLine(turn) }}
                <span
                  v-if="turnPostedFromVoice(turn)"
                  class="nexus-turn-meta__posted-from-voice"
                >{{ resolvedLabels.postedFromVoice || 'posted from voice' }}</span>
              </div>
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
              <div v-if="turn.pending" class="nexus-voice-partial">{{ resolvedLabels.voiceTranscribing || 'transcribing…' }}</div>
              <div v-if="turnAttachments(turn).length" class="nexus-attachment-chips">
                <button
                  v-for="attachment in turnAttachments(turn)"
                  :key="attachment.ref || attachment.filename"
                  type="button"
                  class="nexus-chip nexus-chip--attachment"
                  :class="{ 'nexus-chip--with-thumb': shouldRenderImageThumb(attachment) }"
                  :title="attachmentChipLabel(attachment)"
                  @click="$emit('preview-attachment', attachment)"
                >
                  <img
                    v-if="shouldRenderImageThumb(attachment)"
                    class="nexus-chip__thumb"
                    :src="attachmentThumbUrl(attachment)"
                    :alt="attachmentChipLabel(attachment)"
                  />
                  <span v-else class="nexus-chip__fallback">
                    <span class="nexus-chip__badge">{{ attachmentTypeIcon(attachment) }}</span>
                    <span class="nexus-chip__name">{{ attachmentChipLabel(attachment) }}</span>
                  </span>
                </button>
              </div>
              <tool-call-timeline
                v-if="timelineEvents(turn).length"
                :events="timelineEvents(turn)"
                :tool-events="turn.rawToolStream || []"
                :streaming="isLiveTurn(turn)"
                :conversation-id="resolvedPanel.conversationId"
                :choice-active="isChoiceActive(turn)"
                :poll-workload="pollWorkload"
                :resolve-stored-file="resolveStoredFile"
                :trigger-check-back="triggerCheckBack"
                :mode-transition="modeTransitionState"
                :open-question="openQuestion"
                @approve="$emit('approve-tool', $event)"
                @revert="$emit('revert-tool', $event)"
                @choice-select="$emit('choice-select', $event)"
                @answer-question="$emit('answer-question', $event)"
                @check-back-resume="$emit('check-back-resume')"
                @switch-mode="onSwitchModeRequested"
                @subagent-pause="$emit('subagent-pause', $event)"
                @subagent-cancel="$emit('subagent-cancel', $event)"
                @subagent-open="$emit('subagent-open', $event)"
                @subagent-message="$emit('subagent-message', $event)"
                @subagent-task-toggle="$emit('subagent-task-toggle', $event)"
                @subagent-review-approval="$emit('subagent-review-approval', $event)"
              />
              <div
                v-if="turn.role === 'user' && turn.deliveryStatus"
                class="nexus-delivery"
                :class="'nexus-delivery--' + turn.deliveryStatus"
              >
                <span v-if="turn.deliveryStatus === 'sending'" class="nexus-delivery__status">
                  <span class="nexus-spin">↻</span> Sending…
                </span>
                <span v-else-if="turn.deliveryStatus === 'sent'" class="nexus-delivery__status">
                  ✓ Sent
                </span>
                <button
                  v-else-if="turn.deliveryStatus === 'failed'"
                  type="button"
                  class="nexus-delivery__status nexus-delivery__status--failed"
                  @click="toggleDeliveryError(turn.id)"
                >
                  ⚠ Failed — tap for details
                </button>
                <div
                  v-if="turn.deliveryStatus === 'failed' && expandedDeliveryErrorId === turn.id"
                  class="nexus-delivery__error"
                >
                  <div class="nexus-delivery__error-code">{{ (turn.deliveryError && turn.deliveryError.code) || 'error' }}</div>
                  <div>{{ (turn.deliveryError && turn.deliveryError.message) || 'Message failed to send' }}</div>
                  <pre
                    v-if="turn.deliveryError && turn.deliveryError.details"
                    class="nexus-delivery__error-details"
                  >{{ turn.deliveryError.details }}</pre>
                </div>
              </div>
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

        <div class="nexus-chat-panel__composer-prefix">
          <slot name="composer-prefix" :panel="resolvedPanel" />
        </div>

        <div v-if="!showEmptyStarter" class="nexus-chat-panel__composer">
          <composer-attachment-rail
            :items="railItems"
            :can-add-more="attachmentSupported && canAddMore && pendingItems.length > 0"
            :labels="attachmentRailLabels"
            @remove="removePendingItem"
            @retry="retryPendingItem"
            @add-more="pickAttachment"
          />
          <slot
            name="composer"
            :draft="draft"
            :set-draft="setDraft"
            :send="send"
            :can-send="canSend"
            :disabled="isComposerDisabled"
            :attachment-supported="attachmentSupported"
            :call-supported="callSupported"
            :upload-in-flight="uploadInFlight"
            :can-add-more="canAddMore"
            :pick-attachment="pickAttachment"
            :onPaste="onComposerPaste"
            :ingestFiles="ingestFiles"
            :mode-transition="modeTransitionState"
            :start-mode-transition="startModeTransition"
            :cancel-mode-transition="cancelModeTransition"
          >
            <textarea
              :value="draft"
              class="nexus-composer-input"
              rows="2"
              :placeholder="resolvedLabels.composerPlaceholder"
              :disabled="isComposerDisabled"
              @input="onDraftInput"
              @paste="onComposerPaste"
              @keydown.enter.exact.prevent="onEnterSend"
            />
            <div class="nexus-composer-footer">
              <span v-if="isComposerDisabled || sendBlockedHint" class="nexus-warn">
                {{
                  sendBlockedHint ||
                  (throttled
                    ? `Throttled — ${panelThrottleRemainingSec}s`
                    : uploadInFlight
                      ? resolvedLabels.uploading
                      : '')
                }}
              </span>
              <span v-else />
              <slot
                name="composer-actions"
                :panel="resolvedPanel"
                :streaming="resolvedPanel.streaming"
              />
              <button
                v-if="resolvedPanel.streaming"
                type="button"
                class="nexus-btn"
                @click="$emit('cancel-stream', { panelIndex, conversationId: resolvedPanel.conversationId })"
              >
                Cancel
              </button>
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
      @open-context="openContextFromBilling"
    />
  </div>
</template>

<script>
import {
  findChatContact,
  resolveConversationAvatarUrl,
  collectFilesFromClipboard,
  collectFilesFromDataTransfer,
  dataTransferHasFiles,
  looksLikeImageFile,
  partitionChatAttachmentFiles,
  snapshotChatFiles,
  uploadOptsForChatFileDestination,
  MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
  isUploadAbortError,
  collectSubAgentRuns,
  visibleSubAgentStripRuns,
  useModeTransition,
  formatModeTransitionCountdown,
  modeLabel,
  formatTurnSenderLine,
  conversationHighlightsAgent,
  resolveConversationListMode,
  workingOnRunsFromTurns,
  permissionSummaryIsEmpty,
  buildPermissionSummary,
  resolveConversationLabel,
  UNTITLED_CONVERSATION_LABEL,
  usageBarModel,
  resolveOwnerAvatarUrl,
} from '@nexus/chat-core';
import { renderChatMarkdown } from '../markdown';
import { ToolCallTimeline, toolTimelineProps, ensureToolWidgetStyles, SubAgentsStrip, WorkingOnStrip, PermissionSummaryCard, PendingPauseCardWidget } from '../tools';
import GroupRoomLeaveSection from './GroupRoomLeaveSection.vue';
import ComposerAttachmentRail from './ComposerAttachmentRail.vue';
import RealtimeCallPanel from '../voice/RealtimeCallPanel.vue';
import SessionSummaryChips from './SessionSummaryChips.vue';
import LinkedSubChatBanner from './LinkedSubChatBanner.vue';
import SpeakTurnWidget from './SpeakTurnWidget.vue';
import ConversationBillingPopover from './ConversationBillingPopover.vue';
import { DEFAULT_PANEL_LABELS, formatCallDuration, formatMoneyMinor, spendLabelForCurrency } from './labels';
import { createMessageListAutoScroll } from './message-list-scroll';
import {
  applyDraftRestore,
  attachmentChipLabel,
  attachmentThumbUrl,
  attachmentTypeIcon,
  isImageAttachment,
  shouldRenderImageThumb,
  turnAttachmentsFromPending,
} from './attachment-render.util';
import { isPostedFromVoice, isVoiceBubble, buildCallBanner } from '@nexus/chat-core';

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
    billingIssue: null,
    usage: null,
    queuedMessages: [],
    activeSubAgentCount: 0,
    backgroundSubAgentCompleted: false,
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
    SessionSummaryChips,
    ComposerAttachmentRail,
    SubAgentsStrip,
    WorkingOnStrip,
    PermissionSummaryCard,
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
    /**
     * Host presentation for the open room: 'group' | 'agent' | 'user' | 'dm'.
     * A 1:1 room stays a DM until a third participant joins.
     */
    presentation: { type: String, default: null },
    collapsed: { type: Boolean, default: false },
    sidebarOpen: { type: Boolean, default: true },
    /**
     * sidebar: full list. hidden: no list. drawer: button opens the list
     * filtered to lockedAgent. Omitted follows the lock.
     */
    conversationList: { type: String, default: '' },
    /** Mark this virtual employee's rows. Other rows stay visible. */
    highlightAgentId: { type: String, default: '' },
    /** When set, a drawer lists only this virtual employee's threads. */
    lockedAgent: { type: Object, default: null },
    /** When false, host provides its own context % / History / Compact cluster in header-actions. */
    showDefaultContextButton: { type: Boolean, default: true },
    /** Host chrome: split-screen toggle between sidebar collapse and minimize. */
    showSplitButton: { type: Boolean, default: false },
    /** @type {'floating'|'split'|'popout'} */
    windowMode: { type: String, default: 'floating' },
    /** Allow parent floating shell to drag via the header. */
    headerDraggable: { type: Boolean, default: false },
    pendingApprovalsCount: { type: Number, default: 0 },
    /**
     * Plan Part C9 — open ledger items shown in the "working on" strip.
     * Host-supplied (backend data); optional and tolerant.
     */
    workingOnLedger: { type: Array, default: () => [] },
    /**
     * Plan Part C5 — permission summary inputs (capabilities, toolPacks,
     * outboundAudiences, outboundChannels, toolApprovalMode). Host-supplied;
     * the card renders nothing when absent. Read-only — it grants nothing.
     */
    permissionSummary: { type: Object, default: null },
    getRoom: { type: Function, default: null },
    leaveRoom: { type: Function, default: null },
    pollWorkload: { type: Function, default: null },
    /** (fileId) => signed browser URL for a stored image/audio/video file. */
    resolveStoredFile: { type: Function, default: null },
    triggerCheckBack: { type: Function, default: null },
    uploadAttachment: { type: Function, default: null },
    labels: { type: Object, default: () => ({}) },
    throttledExternal: { type: Boolean, default: false },
    throttleRemainingMs: { type: Number, default: 0 },
    /** When chat is set, send via chat.sendMessage unless a host @send listener is present. */
    autoSend: { type: Boolean, default: true },
    /** P8-8/C-4e: shared mode-transition timer duration — default is a confirmation affordance, not a spinner. */
    modeTransitionDurationMs: { type: Number, default: 600 },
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
    /** Session rows used to resolve parent conversation title in subagent chats. */
    sessions: { type: Array, default: () => [] },
    /** Room title, else agent nickname. Empty keeps the contact-derived header name. */
    headerTitle: { type: String, default: '' },
    /** Owner org logo or user avatar, drawn half behind the agent avatar. */
    ownerAvatarUrl: { type: String, default: '' },
    /**
     * Server `ownerAttribution` for the open conversation. When set, it decides
     * the second image. `ownerAvatarUrl` is only the host fallback.
     */
    ownerAttribution: { type: Object, default: null },
    /** Authenticated viewer id — maps user turns to "You". */
    viewerUserId: { type: String, default: null },
    /** Auto-speak assistant replies (drives SpeakTurnWidget). */
    autoVoice: { type: Boolean, default: false },
    /**
     * History paging. pageSize is advisory (the host requests it).
     * loadMore: 'scroll' fetches when the list is near the top, 'button' shows
     * "Load earlier messages" and does not auto-fetch.
     */
    history: {
      type: Object,
      default: () => ({ pageSize: 10, loadMore: 'scroll' }),
    },
    /** Command client for TTS / billing (optional; host may inject via speak slot). */
    commandClient: { type: Object, default: null },
    /** Whether the viewer can open global agent voice config. */
    canConfigureAgent: { type: Boolean, default: false },
    /** Agent / VE id for contact-tts and config deep-link. */
    agentId: { type: String, default: null },
    virtualAgentId: { type: String, default: null },
    fallbackTtsModelId: { type: String, default: null },
  },
  data() {
    return {
      draft: '',
      pendingItems: [],
      sentTurnPreviewUrls: [],
      uploadPumpRunning: false,
      dragDepth: 0,
      embedState: null,
      embedUnsubscribe: null,
      expandedDeliveryErrorId: null,
      // P8-8: single `useModeTransition` instance owned by the panel, shared by
      // the header chip (via the header-actions scoped slot), the message-level
      // badge below, and ToolCallTimeline's ModeRefusalChipWidget — so all three
      // surfaces agree on "current" mid-transition. The controller itself
      // (functions only) is kept off `data` to avoid Vue2 reactivity walking it;
      // only the plain-object state snapshot is reactive.
      modeTransitionState: null,
      avatarImgFailed: false,
      subchatDelivery: 'queue',
      billingOpen: false,
      dismissedSubAgentIds: [],
      drawerOpen: false,
      /** Part D item 29 — ticks once a second while a call banner is live. */
      callTickMs: Date.now(),
      callTickTimer: null,
    };
  },
  computed: {
    resolvedLabels() {
      return { ...DEFAULT_PANEL_LABELS, ...(this.labels || {}) };
    },
    resolvedOwnerAvatarUrl() {
      return resolveOwnerAvatarUrl({
        ownerAttribution: this.ownerAttribution,
        fallbackUrl: this.ownerAvatarUrl,
      }) || '';
    },
    listMode() {
      const requested = this.conversationList;
      return resolveConversationListMode({
        conversationList: requested === 'sidebar' || requested === 'hidden' || requested === 'drawer' ? requested : null,
        lockedAgent: this.lockedAgent && this.lockedAgent.virtualEmployeeId ? this.lockedAgent : null,
      });
    },
    listVisible() {
      if (this.listMode === 'hidden') return false;
      if (this.listMode === 'drawer') return this.drawerOpen;
      return this.sidebarOpen;
    },
    listedContacts() {
      const rows = this.resolvedContacts || [];
      if (this.listMode !== 'drawer') return rows;
      const id = (this.lockedAgent && this.lockedAgent.virtualEmployeeId) || '';
      if (!id) return rows;
      return rows.filter((contact) =>
        conversationHighlightsAgent(
          {
            virtualEmployeeId: contact && contact.virtualEmployeeId,
            agentId: contact && contact.agentId,
            contactId: contact && contact.id,
            id: contact && contact.id,
          },
          id,
        ),
      );
    },
    splitButtonTitle() {
      if (this.windowMode === 'split') {
        return this.resolvedLabels.exitSplitScreen || 'Exit split screen';
      }
      return this.resolvedLabels.splitScreen || 'Split screen';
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
    /**
     * Plan Part C9 — "working on" strip inputs. Active sub-agent runs come from
     * the thread; open ledger items are supplied by the host via the
     * `working-on-ledger` prop (optional, tolerant default: none).
     */
    workingOnRuns() {
      return workingOnRunsFromTurns(this.resolvedPanel?.turns || []);
    },
    workingOnLedgerItems() {
      return Array.isArray(this.workingOnLedger) ? this.workingOnLedger : [];
    },
    /**
     * Plan Part C5 — build the read-only permission summary from the host inputs.
     * Returns null when the host supplies nothing (or when the summary is empty)
     * so the card stays hidden. Read-only.
     */
    permissionSummaryResolved() {
      if (!this.permissionSummary || typeof this.permissionSummary !== 'object') return null;
      const summary = buildPermissionSummary(this.permissionSummary);
      return permissionSummaryIsEmpty(summary) ? null : summary;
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
        billingIssue: state.billingIssue || null,
        throttle: state.throttle || null,
        spendLimits: state.spendLimits || null,
        activeCall: state.activeCall || null,
        queuedMessages: state.queuedMessages || [],
        aiDisclosure: state.aiDisclosure || null,
      };
    },
    resolvedPanel() {
      return this.panel || this.panelFromChat || emptyPanel();
    },
    resolvedContacts() {
      if (this.contacts && this.contacts.length) return this.contacts;
      if (this.chat && this.chat.getState) {
        return (this.embedState || this.chat.getState()).contacts || [];
      }
      return [];
    },
    contactRecord() {
      return findChatContact(this.resolvedContacts, this.resolvedPanel.contactId);
    },
    historyLoading() {
      return !!this.resolvedPanel?.historyLoading;
    },
    historyLoadingMore() {
      return !!this.resolvedPanel?.historyLoadingMore;
    },
    showEmptyStarter() {
      const panel = this.resolvedPanel || {};
      const kind = panel.target && panel.target.kind;
      if (kind && kind !== 'none') return false;
      return (
        !panel.conversationId &&
        !panel.roomId &&
        !panel.streaming &&
        !(panel.turns || []).length &&
        !panel.historyLoading
      );
    },
    showLoadOlderButton() {
      const mode = (this.history && this.history.loadMore) || 'scroll';
      return mode === 'button' && !!this.resolvedPanel?.historyHasMore && !this.historyLoading;
    },
    contactName() {
      const forced = String(this.headerTitle || '').trim()
      if (forced) return forced
      const room = (this.rooms || []).find(
        (entry) => entry.id === this.resolvedPanel.roomId || entry.id === this.resolvedPanel.contactId,
      );
      const panelName = this.resolvedPanel.name || this.resolvedPanel.contactName;
      const contactName = this.contactRecord && this.contactRecord.name;
      // Shared precedence — region `displayTitle`, then the room title, then the
      // contact/agent name, then a stored panel name, then a neutral literal. A
      // raw id/UUID is never a label, so the panel's own id and any internal-id
      // shape fall through to 'Chat'.
      const label = resolveConversationLabel({
        displayTitle: this.resolvedPanel.displayTitle,
        title: (room && room.title) || this.resolvedPanel.title,
        name: contactName || panelName,
        agentName: this.resolvedPanel.agentName,
        conversationId: this.resolvedPanel.contactId,
      });
      return label === UNTITLED_CONVERSATION_LABEL ? 'Chat' : label;
    },
    contactAvatarUrl() {
      return resolveConversationAvatarUrl(this.contactRecord, this.resolvedPanel);
    },
    avatarImgKey() {
      const contactId = (this.contactRecord && this.contactRecord.id) || this.resolvedPanel.contactId || '';
      return `${contactId}|${this.contactAvatarUrl || ''}`;
    },
    contactInitials() {
      const name = String(this.contactName || '?').trim();
      const parts = name.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return name.slice(0, 2).toUpperCase() || '?';
    },
    contactTypeBadge() {
      if (this.contactType === 'group') return 'Group';
      if (this.contactType === 'agent') return 'Agent';
      if (this.contactType === 'user') return 'Direct message';
      return '';
    },
    activeRoom() {
      const roomId = this.resolvedPanel.roomId;
      if (!roomId) return null;
      return (this.rooms || []).find(
        (entry) => entry && (entry.id === roomId || entry.roomId === roomId),
      ) || null;
    },
    contactType() {
      const forced = this.presentation;
      if (forced === 'group' || forced === 'agent' || forced === 'user') return forced;
      if (forced === 'dm') return 'user';
      if (this.resolvedPanel.roomId) return roomPresentation(this.activeRoom);
      const raw = (this.contactRecord && this.contactRecord.type) || this.resolvedPanel.type || null;
      if (raw === 'asset_agent') return 'agent';
      return raw;
    },
    sendBlockedHint() {
      if (this.resolvedPanel.streaming) return 'Waiting for response…';
      if (this.uploadInFlight) return this.resolvedLabels.uploading || 'Uploading…';
      if (this.creditsInsufficient) return 'Insufficient credits';
      if (this.throttled) return `Throttled — ${this.panelThrottleRemainingSec}s`;
      return '';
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
      if (this.showBillingIssueSlot) return true;
      const c = this.resolvedPanel.credits;
      if (!c) return false;
      if (typeof c.availableCents === 'number' && c.availableCents <= 0) return true;
      const reason = String((this.resolvedPanel.throttle && this.resolvedPanel.throttle.reason) || '').toLowerCase();
      return reason.includes('insufficient') && reason.includes('credit');
    },
    showBillingIssueSlot() {
      return Boolean(this.resolvedPanel && this.resolvedPanel.billingIssue && this.resolvedPanel.billingIssue.code);
    },
    isComposerDisabled() {
      return (
        this.throttled ||
        this.creditsInsufficient ||
        this.showBillingIssueSlot ||
        (this.resolvedPanel.spendLimits && this.resolvedPanel.spendLimits.reached) ||
        this.resolvedPanel.streaming
      );
    },
    pendingAttachments() {
      return this.pendingItems
        .filter((item) => item && item.status === 'ready' && item.descriptor)
        .map((item) => item.descriptor);
    },
    uploadInFlight() {
      return this.pendingItems.some(
        (item) => item && (item.status === 'uploading' || item.status === 'queued'),
      );
    },
    canAddMore() {
      return this.pendingItems.length < MAX_CHAT_ATTACHMENTS_PER_MESSAGE;
    },
    railItems() {
      return this.pendingItems.map((item) => ({
        localId: item.localId,
        filename: item.filename,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        status: item.status,
        progress: item.progress,
        error: item.error,
        previewUrl: item.previewUrl,
        destLabel: this.itemDestLabel(item),
      }));
    },
    attachmentRailLabels() {
      return {
        uploading: this.resolvedLabels.uploading,
        queued: this.resolvedLabels.queued,
        uploadFailed: this.resolvedLabels.uploadFailed,
        removeAttachment: this.resolvedLabels.removeAttachment,
        cancelUpload: this.resolvedLabels.cancelUpload,
        retryUpload: this.resolvedLabels.retryUpload,
        addMore: this.resolvedLabels.addMore,
      };
    },
    canSend() {
      return (
        (this.draft.trim().length > 0 || this.pendingAttachments.length > 0) &&
        !this.isComposerDisabled &&
        !this.uploadInFlight
      );
    },
    displayCurrency() {
      return (
        (this.resolvedPanel.usage && this.resolvedPanel.usage.displayCurrency) ||
        (this.resolvedPanel.credits && this.resolvedPanel.credits.displayCurrency) ||
        null
      );
    },
    /**
     * Dual context/cache bar model. The old `Usage: N tok /M €x Cost: €y` line
     * repeated money the billing popover already owns and showed nothing about
     * prompt caching, so the chrome now renders these two progress bars instead.
     */
    usageBars() {
      return usageBarModel(this.resolvedPanel.usage || null);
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
      if (mode === 'byok' && !this.displayCurrency && Number(credits.usedCents) === 0) {
        return false;
      }
      return true;
    },
    attachmentSupported() {
      return Boolean(this.uploadAttachment || (this.chat && this.chat.uploadAttachment));
    },
    dragOver() {
      return this.dragDepth > 0;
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
    summaryGetter() {
      if (this.chat && typeof this.chat.getConversationSummary === 'function') {
        return (convId) => this.chat.getConversationSummary(convId);
      }
      return null;
    },
    // Part D item 29 — the chat-side banner for a call that is streaming its
    // utterances into this conversation (browser, app or PSTN).
    callBanner() {
      const call = this.resolvedPanel.activeCall || null;
      if (!call) return { visible: false, label: '', controlsVisible: false, elapsedSec: null };
      const state = {
        callSid: call.callSid || null,
        surface: call.mode === 'inbound' ? 'pstn' : call.mode || 'browser',
        chatVisible: call.chatVisible !== false,
        startedAtMs: call.startedAtMs != null ? call.startedAtMs : null,
        participants: Array.isArray(call.participants) ? call.participants : [],
      };
      return buildCallBanner(state, {
        viewerIsOwner: this.viewerIsCallOwner,
        nowMs: this.callBannerNowMs,
      });
    },
    /** The banner ticks once a second while a call is live. */
    callBannerNowMs() {
      return this.callTickMs;
    },
    viewerIsCallOwner() {
      const call = this.resolvedPanel.activeCall;
      if (!call) return false;
      const me = this.viewerUserId;
      if (!me) return true;
      return !call.ownerUserId || String(call.ownerUserId) === String(me);
    },
    callParticipantLabel() {
      const call = this.resolvedPanel.activeCall;
      const participants = call && Array.isArray(call.participants) ? call.participants : [];
      if (!participants.length) return '';
      return participants.map((p) => (p && (p.label || p.id)) || 'unknown').join(', ');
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
    // P8-8: message-level mode badge — visible once the host tracks a chatMode
    // on the panel, or while a transition (agent- or user-initiated) is in flight.
    modeBadgeVisible() {
      return Boolean(this.resolvedPanel.chatMode || (this.modeTransitionState && this.modeTransitionState.phase !== 'idle'));
    },
    modeRingCircumference() {
      return (2 * Math.PI * 5.5).toFixed(2);
    },
    modeRingDashOffset() {
      const progress = (this.modeTransitionState && this.modeTransitionState.progress) || 0;
      return (2 * Math.PI * 5.5 * (1 - progress)).toFixed(2);
    },
    modeTransitionCountdown() {
      return formatModeTransitionCountdown((this.modeTransitionState && this.modeTransitionState.remainingMs) || 0);
    },
    messageListAnchor() {
      const p = this.resolvedPanel || {};
      const turns = p.turns || [];
      const last = turns[turns.length - 1] || {};
      const text = last.text || last.content || '';
      const tools = (last.toolEvents && last.toolEvents.length) || 0;
      const stream = (last.rawToolStream && last.rawToolStream.length) || 0;
      return [
        p.conversationId || '',
        p.roomId || '',
        turns.length,
        last.id || '',
        String(text).length,
        tools,
        stream,
        p.streaming ? '1' : '0',
      ].join(':');
    },
  },
  watch: {
    'resolvedPanel.turns'() {
      const anchor = this._historyAnchor;
      if (!anchor) return;
      this.$nextTick(() => {
        const el = this.messageListEl();
        if (!el) return;
        el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
        this._historyAnchor = null;
      });
    },
    contactAvatarUrl() {
      this.avatarImgFailed = false;
    },
    avatarImgKey() {
      this.avatarImgFailed = false;
    },
    collapsed(val) {
      if (!val) this.pinAndScrollMessages();
    },
    'resolvedPanel.conversationId'() {
      this.dismissedSubAgentIds = [];
      this.pinAndScrollMessages();
    },
    'resolvedPanel.roomId'() {
      this.pinAndScrollMessages();
    },
    messageListAnchor() {
      this.scrollMessagesIfPinned();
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
    this._modeTransitionController = useModeTransition({ durationMs: this.modeTransitionDurationMs });
    this.modeTransitionState = this._modeTransitionController.getState();
    this._modeTransitionUnsubscribe = this._modeTransitionController.subscribe((state) => {
      this.modeTransitionState = state;
    });
  },
  mounted() {
    this._messageListScroll = createMessageListAutoScroll({
      getEl: () => this.messageListEl(),
    });
    this.bindMessageListObservers();
    this.pinAndScrollMessages();
    // Part D item 29 — the call banner's elapsed clock. It only runs while a
    // call is actually active, so an idle chat has no timer.
    this.callTickTimer = setInterval(() => {
      if (this.resolvedPanel.activeCall) this.callTickMs = Date.now();
    }, 1000);
  },
  beforeDestroy() {
    this.unbindMessageListObservers();
    if (this.callTickTimer) {
      clearInterval(this.callTickTimer);
      this.callTickTimer = null;
    }
    if (this.embedUnsubscribe) this.embedUnsubscribe();
    if (this._modeTransitionUnsubscribe) this._modeTransitionUnsubscribe();
    if (this._modeTransitionController) this._modeTransitionController.destroy();
    this.revokeAllPreviews();
  },
  methods: {
    /** Progress-bar click opens the fuller context overlay (not the billing card). */
    openContextFromBars() {
      this.$emit('toggle-context');
    },
    /** Conversation-usage donut/cache click → same context overlay. */
    openContextFromBilling() {
      this.billingOpen = false;
      this.$emit('toggle-context');
    },
    contactHighlighted(contact) {
      if (this.listMode !== 'sidebar') return false;
      return conversationHighlightsAgent(
        {
          virtualEmployeeId: contact && contact.virtualEmployeeId,
          agentId: contact && contact.agentId,
          contactId: contact && contact.id,
          id: contact && contact.id,
        },
        this.highlightAgentId,
      );
    },
    openListedContact(contact) {
      if (this.listMode === 'drawer') this.drawerOpen = false;
      this.$emit('select-contact', contact);
    },
    onDismissSubAgentRun(ev) {
      const id = String(ev?.id || ev?.runId || '').trim();
      if (!id) return;
      if (this.dismissedSubAgentIds.includes(id)) return;
      this.dismissedSubAgentIds = [...this.dismissedSubAgentIds, id];
    },
    messageListEl() {
      return this.$refs.messagesEl || null;
    },
    onMessageListScroll() {
      if (this._messageListScroll) this._messageListScroll.onUserScroll();
      this.maybeLoadOlder();
    },
    maybeLoadOlder() {
      const mode = (this.history && this.history.loadMore) || 'scroll';
      if (mode !== 'scroll') return;
      const el = this.messageListEl();
      if (!el || el.scrollTop > 80) return;
      this.requestOlder();
    },
    requestOlder() {
      const panel = this.resolvedPanel || {};
      if (panel.historyLoading || panel.historyLoadingMore || !panel.historyHasMore) return;
      const el = this.messageListEl();
      if (el) this._historyAnchor = { height: el.scrollHeight, top: el.scrollTop };
      this.$emit('load-older', panel);
    },
    pinAndScrollMessages() {
      if (this._messageListScroll) this._messageListScroll.pin();
      this.scrollMessagesIfPinned({ force: true });
    },
    scrollMessagesIfPinned(options) {
      this.$nextTick(() => {
        if (this._messageListScroll) this._messageListScroll.apply(options);
      });
    },
    bindMessageListObservers() {
      const el = this.messageListEl();
      if (!el || typeof ResizeObserver === 'undefined') return;
      this._messageListResizeObserver = new ResizeObserver(() => {
        this.scrollMessagesIfPinned();
      });
      this._messageListResizeObserver.observe(el);
      const content = this.$refs.messagesContentEl;
      if (content && content !== el) this._messageListResizeObserver.observe(content);
    },
    unbindMessageListObservers() {
      if (this._messageListResizeObserver) {
        this._messageListResizeObserver.disconnect();
        this._messageListResizeObserver = null;
      }
    },
    modeLabelFor(mode) {
      return modeLabel(mode);
    },
    /** Exposed for the header-actions scoped slot and for hosts calling via $refs. */
    startModeTransition(to, opts) {
      if (this._modeTransitionController) this._modeTransitionController.start(to, opts);
    },
    /** Recovery path when the actual mode-switch command dispatch fails. */
    cancelModeTransition() {
      if (this._modeTransitionController) this._modeTransitionController.cancel();
    },
    onSwitchModeRequested(payload) {
      // Presentation starts immediately so an agent-initiated switch looks
      // identical to a user-initiated one; the host performs the actual
      // dispatch (it owns the commandClient) and calls cancelModeTransition()
      // via $refs if the command fails.
      this.startModeTransition(payload.required, { from: payload.mode });
      this.$emit('switch-mode-requested', payload);
    },
    onHeaderPointerDown(ev) {
      if (!this.headerDraggable) return;
      const target = ev && ev.target;
      // Only real controls opt out of dragging. The `.header-actions` cluster
      // used to be excluded wholesale, leaving the header with no grabbable
      // surface at all. Gaps inside the cluster stay draggable now, and
      // `onDragBandPointerDown` covers the case where controls fill the header.
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest(
          'button, a, input, select, textarea, label, [role="button"], .dropdown-menu',
        )
      ) {
        return;
      }
      this.$emit('header-drag-start', ev);
    },
    /** Drag band: always draggable, never a control. */
    onDragBandPointerDown(ev) {
      if (!this.headerDraggable) return;
      this.$emit('header-drag-start', ev);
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
     * "live". Feeding every turn the panel-wide `streaming` flag flipped historical
     * timelines into live-strip mode while any agent was working, so their tool rows
     * rendered expanded instead of the compact finished summary.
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
    formatMoney(cents, currency) {
      const cur =
        currency ||
        (this.resolvedPanel.usage && this.resolvedPanel.usage.displayCurrency) ||
        (this.resolvedPanel.credits && this.resolvedPanel.credits.displayCurrency) ||
        null;
      return formatMoneyMinor(cents, cur);
    },
    itemDestLabel(item) {
      if (!item) return '';
      if (item.destination === 'bucket') return this.resolvedLabels.destBucket;
      if (item.expires) return this.resolvedLabels.destExpires;
      return '';
    },
    previewUrlForFile(file) {
      if (!looksLikeImageFile(file) || typeof URL === 'undefined' || !URL.createObjectURL) return '';
      try {
        return URL.createObjectURL(file);
      } catch (_) {
        return '';
      }
    },
    revokePreviewUrl(url) {
      if (!url || typeof URL === 'undefined' || !URL.revokeObjectURL) return;
      try {
        URL.revokeObjectURL(url);
      } catch (_) {
        /* ignore */
      }
    },
    revokeAllPreviews() {
      this.pendingItems.forEach((item) => this.revokePreviewUrl(item && item.previewUrl));
      this.revokeUrlList(this.sentTurnPreviewUrls);
      this.sentTurnPreviewUrls = [];
    },
    newLocalId() {
      return `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    },
    emitReject(file, reason) {
      const name = (file && file.name) || 'file';
      let message = `${name} could not be attached`;
      if (reason === 'empty') message = `${name} is empty`;
      if (reason === 'too_large') message = `${name} exceeds the 100 MiB limit`;
      if (reason === 'too_many') message = `At most 10 files per message (${name} skipped)`;
      const err = new Error(message);
      err.code = reason;
      err.filename = name;
      this.$emit('attachment-error', err);
    },
    async ingestFiles(files, destOpts = {}) {
      const uploader = this.uploadAttachment || (this.chat && this.chat.uploadAttachment);
      if (!uploader) {
        this.$emit('attachment-error', new Error('Upload not available'));
        return;
      }
      const raw = Array.isArray(files) ? files.filter(Boolean) : [];
      if (!raw.length) return;
      let snapped = raw;
      try {
        snapped = await snapshotChatFiles(raw);
      } catch (err) {
        this.$emit('attachment-error', err instanceof Error ? err : new Error('Could not read file'));
        return;
      }
      const { accepted, rejected } = partitionChatAttachmentFiles(snapped, {
        alreadyPending: this.pendingItems.length,
      });
      rejected.forEach((row) => this.emitReject(row.file, row.reason));
      if (!accepted.length) return;
      const destination = destOpts.destination === 'bucket' ? 'bucket' : 'conversation';
      const uploadOpts = uploadOptsForChatFileDestination(destination, {
        workspaceId: destOpts.workspaceId,
        folderId: destOpts.folderId,
        withExpiry: destOpts.withExpiry,
        retentionPolicy: destOpts.retentionPolicy,
        conversationId: destOpts.conversationId || this.resolvedPanel.conversationId || undefined,
      });
      accepted.forEach((file) => {
        this.pendingItems.push({
          localId: this.newLocalId(),
          file,
          filename: file.name || 'attachment.bin',
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size || 0,
          status: 'queued',
          progress: 0,
          error: '',
          descriptor: null,
          fileId: null,
          previewUrl: this.previewUrlForFile(file),
          destination,
          expires: Boolean(destOpts.withExpiry || destOpts.retentionPolicy),
          uploadOpts,
          abort: null,
        });
      });
      void this.runUploadPump();
    },
    async runUploadPump() {
      if (this.uploadPumpRunning) return;
      this.uploadPumpRunning = true;
      try {
        while (true) {
          const next = this.pendingItems.find((item) => item && item.status === 'queued');
          if (!next) break;
          await this.uploadOne(next);
        }
      } finally {
        this.uploadPumpRunning = false;
      }
    },
    async uploadOne(item) {
      const uploader = this.uploadAttachment || (this.chat && this.chat.uploadAttachment);
      if (!uploader) {
        item.status = 'error';
        item.error = 'Upload not available';
        return;
      }
      const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
      item.abort = abort;
      item.status = 'uploading';
      item.progress = 1;
      item.error = '';
      try {
        const uploaded = await uploader(item.file, {
          ...(item.uploadOpts || {}),
          signal: abort ? abort.signal : undefined,
          onProgress: (evt) => {
            const fraction = evt && typeof evt.fraction === 'number' ? evt.fraction : 0;
            item.progress = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
          },
        });
        const descriptor = (uploaded && uploaded.descriptor) || {
          kind: 'entity',
          entityType: 'conversation_attachment',
          ref: (uploaded && (uploaded.fileId || uploaded.id)) || null,
          mimeType: (uploaded && uploaded.mimeType) || item.mimeType,
          filename: (uploaded && uploaded.filename) || item.filename,
        };
        if (!descriptor.ref) throw new Error('Upload did not return a region fileId');
        if (item.status === 'cancelling') {
          this.$emit('attachment-discard', { fileId: descriptor.ref });
          this.dropPendingItem(item.localId, { silent: true });
          return;
        }
        item.descriptor = descriptor;
        item.fileId = descriptor.ref;
        item.status = 'ready';
        item.progress = 100;
        item.abort = null;
        this.$emit('attachment-ready', {
          fileId: descriptor.ref,
          conversationId: this.resolvedPanel.conversationId || null,
        });
      } catch (err) {
        if (isUploadAbortError(err) || item.status === 'cancelling') {
          this.dropPendingItem(item.localId, { silent: true });
          return;
        }
        // eslint-disable-next-line no-console
        console.warn('chat attachment upload failed', err);
        item.status = 'error';
        item.error = err && err.message ? err.message : String(err);
        item.abort = null;
        this.$emit('attachment-error', err);
      }
    },
    async offerIncomingFiles(files, fallbackDest) {
      const raw = Array.isArray(files) ? files.filter(Boolean) : [];
      if (!raw.length) return;
      let snapped = raw;
      try {
        snapped = await snapshotChatFiles(raw);
      } catch (err) {
        this.$emit('attachment-error', err instanceof Error ? err : new Error('Could not read file'));
        return;
      }
      if (this.$listeners && this.$listeners['files-dropped']) {
        this.$emit('files-dropped', snapped);
        return;
      }
      void this.ingestFiles(snapped, fallbackDest || { destination: 'conversation' });
    },
    onComposerPaste(event) {
      const files = collectFilesFromClipboard(event && event.clipboardData);
      if (!files.length) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      const text =
        event && event.clipboardData && typeof event.clipboardData.getData === 'function'
          ? String(event.clipboardData.getData('text/plain') || '')
          : '';
      if (text) this.setDraft((this.draft || '') + text);
      void this.offerIncomingFiles(files, { destination: 'conversation', withExpiry: true });
    },
    transferHasFiles(event) {
      return dataTransferHasFiles(event && event.dataTransfer);
    },
    onDragEnter(event) {
      if (!this.attachmentSupported || !this.transferHasFiles(event)) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      this.dragDepth += 1;
    },
    onDragOver(event) {
      if (!this.attachmentSupported || !this.transferHasFiles(event)) return;
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave() {
      this.dragDepth = Math.max(0, this.dragDepth - 1);
    },
    onDrop(event) {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      this.dragDepth = 0;
      if (!this.attachmentSupported) return;
      const files = collectFilesFromDataTransfer(event && event.dataTransfer);
      if (!files.length) return;
      void this.offerIncomingFiles(files, { destination: 'conversation', withExpiry: true });
    },
    async pickAttachment() {
      const uploader = this.uploadAttachment || (this.chat && this.chat.uploadAttachment);
      if (!uploader || !this.canAddMore) return;
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.onchange = async () => {
        const list = input.files ? Array.from(input.files) : [];
        if (!list.length) return;
        await this.ingestFiles(list, { destination: 'conversation' });
      };
      input.click();
    },
    removePendingItem(localId) {
      const item = this.pendingItems.find((row) => row && row.localId === localId);
      if (!item) return;
      if (item.status === 'uploading' && item.abort) {
        item.status = 'cancelling';
        try {
          item.abort.abort();
        } catch (_) {
          /* ignore */
        }
        return;
      }
      if (item.fileId) this.$emit('attachment-discard', { fileId: item.fileId });
      this.dropPendingItem(localId);
    },
    retryPendingItem(localId) {
      const item = this.pendingItems.find((row) => row && row.localId === localId);
      if (!item || item.status !== 'error') return;
      item.status = 'queued';
      item.progress = 0;
      item.error = '';
      void this.runUploadPump();
    },
    dropPendingItem(localId, opts = {}) {
      const idx = this.pendingItems.findIndex((row) => row && row.localId === localId);
      if (idx < 0) return;
      const item = this.pendingItems[idx];
      this.revokePreviewUrl(item && item.previewUrl);
      this.pendingItems.splice(idx, 1);
      if (!opts.silent) return;
    },
    async send() {
      if (!this.canSend) {
        this.$emit('send-blocked', {
          reason: this.sendBlockedHint || 'empty',
          panelIndex: this.panelIndex,
        });
        return;
      }
      const readyItems = this.pendingItems.filter((item) => item && item.status === 'ready');
      const leftover = this.pendingItems.filter((item) => item && item.status !== 'ready');
      const attachments = turnAttachmentsFromPending(readyItems);
      const payload = {
        text: this.draft.trim(),
        panelIndex: this.panelIndex,
        attachments,
      };
      const snapshot = {
        text: this.draft,
        pendingItems: readyItems.map((item) => ({ ...item, abort: null })),
      };
      const previewUrls = readyItems.map((item) => item.previewUrl).filter(Boolean);
      this.draft = '';
      this.pendingItems = leftover;
      this.sentTurnPreviewUrls = (this.sentTurnPreviewUrls || []).concat(previewUrls);
      const hostHandlesSend = Boolean(this.$listeners && this.$listeners.send);
      try {
        if (
          this.autoSend &&
          this.chat &&
          typeof this.chat.sendMessage === 'function' &&
          !hostHandlesSend
        ) {
          const result = await this.chat.sendMessage(payload.text, {
            conversationId: this.resolvedPanel.conversationId || undefined,
            contactId: this.resolvedPanel.contactId || undefined,
            roomId: this.resolvedPanel.roomId || undefined,
            attachments: payload.attachments,
          });
          if (result && result.ok === false) {
            this.restoreDraft(snapshot);
            this.$emit('send-failed', { ...result, panelIndex: this.panelIndex, snapshot });
            return;
          }
          if (payload.attachments && payload.attachments.length) {
            this.$emit('attachment-ready', {
              conversationId: this.resolvedPanel.conversationId || null,
            });
          }
          return;
        }
        this.$emit('send', {
          ...payload,
          _draftSnapshot: snapshot,
          restoreDraft: (opts) => this.restoreDraft(snapshot, opts),
        });
      } catch (err) {
        this.restoreDraft(snapshot);
        this.$emit('send-failed', {
          ok: false,
          code: 'exception',
          message: err && err.message ? err.message : String(err),
          panelIndex: this.panelIndex,
          snapshot,
        });
      }
    },
    onEnterSend() {
      if (!this.canSend) {
        this.$emit('send-blocked', {
          reason: this.sendBlockedHint || 'empty',
          panelIndex: this.panelIndex,
        });
        return;
      }
      return this.send();
    },
    isImageAttachment,
    shouldRenderImageThumb,
    attachmentChipLabel,
    attachmentTypeIcon,
    attachmentThumbUrl,
    restoreDraft(snapshot, opts) {
      const next = applyDraftRestore(this, snapshot, opts);
      this.draft = next.draft;
      this.pendingItems = Array.isArray(next.pendingItems)
        ? next.pendingItems.map((item) => ({ ...item, abort: null }))
        : [];
    },
    clearReadyAttachments() {
      this.pendingItems = this.pendingItems.filter((item) => item && item.status !== 'ready');
    },
    revokeUrlList(urls) {
      if (!urls || !urls.length || typeof URL === 'undefined' || !URL.revokeObjectURL) return;
      urls.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {
          /* ignore */
        }
      });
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
    /** Part D item 29 — a spoken utterance bubble shows the mic marker. */
    turnIsVoice(turn) {
      return isVoiceBubble(turn);
    },
    /** Part D item 29 — an assistant `post_to_chat` message is marked. */
    turnPostedFromVoice(turn) {
      return isPostedFromVoice(turn);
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
    toggleDeliveryError(turnId) {
      this.expandedDeliveryErrorId =
        this.expandedDeliveryErrorId === turnId ? null : turnId;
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
  flex-shrink: 0;
}
.nexus-chat-panel__header--draggable {
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.nexus-chat-panel__header--draggable:active {
  cursor: grabbing;
}
/*
 * Grabbable slack between the identity block and the action cluster.
 * min-width keeps a real target even when the header is crowded;
 * flex:1 lets it absorb the leftover space when there is more room.
 */
.nexus-chat-panel__drag-band {
  flex: 1 1 24px;
  min-width: 24px;
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
}
.nexus-chat-panel__drag-band:active {
  cursor: grabbing;
}
.nexus-chat-panel__drag-band:hover .nexus-chat-panel__drag-grip,
.nexus-chat-panel__drag-band:active .nexus-chat-panel__drag-grip {
  opacity: 0.75;
}
.nexus-chat-panel__drag-grip {
  width: 22px;
  height: 3px;
  border-radius: 2px;
  background: #ced4da;
  opacity: 0.4;
  transition: opacity 0.15s ease;
}
.nexus-chat-panel__header-left,
.nexus-chat-panel__header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nexus-chat-panel__identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.nexus-chat-panel__identity:hover .nexus-chat-panel__title {
  color: #51cbce;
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
  position: relative;
  z-index: 0;
  margin-right: -11px;
  background: #f4f3ef;
}
.nexus-chat-panel__avatar {
  position: relative;
  z-index: 1;
  box-shadow: 0 0 0 2px #fff;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #51cbce;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  overflow: visible;
  flex-shrink: 0;
}
.nexus-chat-panel__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
}
.nexus-chat-panel__avatar-badge {
  position: absolute;
  right: -3px;
  bottom: -3px;
  font-size: 7px;
  font-weight: 700;
  line-height: 1;
  padding: 2px 3px;
  border-radius: 4px;
  border: 1px solid #fff;
  z-index: 1;
}
.nexus-chat-panel__avatar-badge--ai {
  background: #6f42c1;
  color: #fff;
}
.nexus-chat-panel__avatar-badge--group {
  background: #51bcda;
  color: #fff;
}
.nexus-chat-panel__header-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}
.nexus-chat-panel__title {
  font-weight: 700;
  color: #66615b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 180px;
}
.nexus-chat-panel__type-badge {
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #6c757d;
}
.nexus-chat-panel__body {
  display: flex;
  flex: 1;
  min-height: 0;
  max-height: none;
}
.nexus-chat-panel__sidebar {
  width: 168px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border-right: 1px solid #e9ecef;
  background: #fff;
}
.nexus-chat-panel__sidebar > :first-child {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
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
.nexus-contact-row--highlight {
  box-shadow: inset 3px 0 0 #3d8bfd;
}
.nexus-chat-panel__body {
  position: relative;
}
.nexus-chat-panel__sidebar--drawer {
  position: absolute;
  z-index: 4;
  top: 0;
  bottom: 0;
  left: 0;
  width: min(280px, 88%);
  background: #fff;
  box-shadow: 8px 0 24px rgba(0, 0, 0, 0.18);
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
  flex-shrink: 0;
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
  justify-content: flex-start;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 8px;
  border-bottom: 1px solid #e9ecef;
  color: #6c757d;
  font-size: 12px;
}
.nexus-chat-panel__meta-left {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.nexus-chat-panel__meta-extra {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.nexus-chat-panel__meta-btn {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.nexus-chat-panel__meta-btn:hover {
  color: #51cbce;
  text-decoration: underline;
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
/* Part D item 29 — mic marker on a spoken utterance, "posted from voice" chip. */
.nexus-turn-meta__mic {
  margin-right: 3px;
  font-size: 10px;
}
.nexus-turn-meta__posted-from-voice {
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.08);
  font-size: 10px;
  font-style: italic;
}
.nexus-voice-partial {
  margin-top: 2px;
  font-size: 11px;
  opacity: 0.6;
  font-style: italic;
}
/* Part D item 29 — the call-in-progress banner. */
.nexus-call-banner {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0;
  padding: 5px 8px;
  border-radius: 6px;
  background: rgba(81, 203, 206, 0.12);
  font-size: 12px;
  line-height: 1.3;
}
.nexus-call-banner__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #51cbce;
  animation: nexus-call-banner-pulse 1.4s infinite ease-in-out;
}
@keyframes nexus-call-banner-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
.nexus-call-banner__elapsed {
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}
.nexus-call-banner__who {
  color: var(--nx-muted, #6b7280);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nexus-call-banner__spacer {
  flex: 1 1 auto;
}
.nexus-call-banner__chip {
  padding: 0 6px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.06);
  font-size: 11px;
}
.nexus-call-banner__control {
  flex: 0 0 auto;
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
.nexus-delivery {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.3;
}
.nexus-delivery__status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 0.9;
}
.nexus-delivery--sending .nexus-delivery__status {
  opacity: 0.85;
}
.nexus-delivery--sent .nexus-delivery__status {
  opacity: 0.7;
}
.nexus-delivery__status--failed {
  border: 0;
  background: transparent;
  color: #fff;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
  font: inherit;
}
.nexus-message-bubble.user .nexus-delivery__status--failed {
  color: #fff;
}
.nexus-delivery__error {
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.18);
  color: #fff;
  white-space: pre-wrap;
  word-break: break-word;
}
.nexus-delivery__error-code {
  font-weight: 700;
  margin-bottom: 2px;
  text-transform: uppercase;
  font-size: 10px;
  letter-spacing: 0.02em;
}
.nexus-delivery__error-details {
  margin: 6px 0 0;
  font-size: 10px;
  opacity: 0.9;
  white-space: pre-wrap;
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
.nexus-chat-panel__composer-prefix {
  flex-shrink: 0;
  min-width: 0;
}
.nexus-chat-panel__composer-prefix:empty {
  display: none;
}
.nexus-chat-panel__composer {
  border-top: 1px solid #e9ecef;
  padding: 8px;
  flex-shrink: 0;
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
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f8f9fa;
  border: 1px solid #e9ecef;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
  max-width: 160px;
}
.nexus-chip--attachment {
  padding: 0;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
}
.nexus-chip-thumb {
  width: 80px;
  height: 80px;
  object-fit: cover;
  display: block;
}
.nexus-chip--with-thumb {
  flex-direction: column;
  align-items: flex-start;
  padding: 4px;
  max-width: 96px;
}
.nexus-chip__thumb {
  width: 80px;
  height: 80px;
  object-fit: cover;
  border-radius: 3px;
  background: #111;
  display: block;
}
.nexus-chip__fallback {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  max-width: 180px;
}
.nexus-chip__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.nexus-chip__badge {
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: #6c757d;
}
.nexus-chip__remove {
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  line-height: 1;
  color: #6c757d;
  font-size: 14px;
}
.nexus-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(81, 203, 206, 0.16);
  border: 2px dashed #51cbce;
  pointer-events: none;
}
.nexus-drop-overlay__inner {
  font-weight: 600;
  color: #117a7c;
  background: #fff;
  border-radius: 8px;
  padding: 8px 14px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}
.nexus-chat-panel--dragover {
  outline: none;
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
.nexus-btn-link--split {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  color: #66615b;
}
.nexus-btn-link--split.is-active {
  color: #51cbce;
}
.nexus-split-icon {
  display: block;
  width: 12px;
  height: 10px;
  border: 1.5px solid currentColor;
  border-radius: 2px;
  position: relative;
  box-sizing: border-box;
}
.nexus-split-icon::after {
  content: '';
  position: absolute;
  top: -1.5px;
  bottom: -1.5px;
  left: 50%;
  width: 1.5px;
  background: currentColor;
  transform: translateX(-50%);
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
.nexus-history-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 0 12px;
}
.nexus-history-skeleton span {
  display: block;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(90deg, rgba(127,127,127,0.15), rgba(127,127,127,0.35), rgba(127,127,127,0.15));
  background-size: 200% 100%;
  animation: nexus-history-shimmer 1.1s ease-in-out infinite;
}
.nexus-history-skeleton span:nth-child(2) { width: 72%; margin-left: auto; }
.nexus-history-more,
.nexus-load-older {
  display: block;
  margin: 4px auto 8px;
  font-size: 12px;
}
@keyframes nexus-history-shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}
</style>
