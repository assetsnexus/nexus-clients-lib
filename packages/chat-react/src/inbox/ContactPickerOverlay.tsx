import { useEffect, useMemo, useState } from 'react';
import type { ChatContact } from '@nexus/chat-core';
import {
  appPickerGroups,
  dedupePickerContacts,
  filterPickerContacts,
  formatPickerAge,
  pickerGroups,
  pickerPool,
  type AgentPickerTab,
  type PickerApp,
  type PickerGroup,
  type PickerMode,
} from '../inbox/pickerContacts.js';
import { conversationInitials } from '../inbox/inboxRows.js';
import { CachedAvatarImage } from '../components/CachedAvatarImage.js';

export type ContactPickerSelection = {
  contact: ChatContact;
  /** Optional name typed by the user for the new thread/room. */
  name: string;
  /**
   * Start a brand-new conversation instead of resuming the existing one.
   * DM mode exposes this as an explicit checkbox; agent mode is always new.
   */
  forceNew: boolean;
};

/** A cached conversation the picker can reopen ("Open last"). */
export type PickerLastChat = {
  conversationId: string;
  /** Epoch ms of the last activity, for the age label. */
  updatedAt: number;
};

export type ContactPickerOverlayProps = {
  open: boolean;
  mode: PickerMode;
  contacts: ChatContact[];
  /** Offer the optional "name this conversation" field (portal `allow-name`). */
  allowName?: boolean;
  /**
   * Contact ids that already have a conversation the picker can reopen. In DM
   * mode those rows are labelled "Resume" instead of "New", so the user knows
   * selecting keeps their history rather than starting over.
   */
  resumableContactIds?: string[] | null;
  /**
   * Agent mode: installed Nexus apps + their agents (the "Apps" tab). Loaded by
   * the host from grants + app installs.
   */
  apps?: PickerApp[];
  /**
   * Agent mode: the most recent cached conversation per contact id, so a row can
   * offer "Open last" (with its age) instead of always starting fresh.
   */
  lastByContactId?: Record<string, PickerLastChat> | null;
  /** Agent mode: open the cached conversation instead of starting a new one. */
  onOpenLast?: (contact: ChatContact) => void;
  saving?: boolean;
  error?: string | null;
  /**
   * Commands the app's grant is missing (the chat's `permissionDenied` state).
   * When the list is empty because of these, the picker explains the gap and
   * offers a request-access action instead of a bare "No agents found".
   */
  permissionDenied?: Array<{ command: string; message: string }> | null;
  /** Request the missing permissions (on-demand) and open the approval. */
  onRequestPermissions?: () => void;
  requestingPermissions?: boolean;
  /** Result of the request, shown under the warning. */
  permissionNotice?: string | null;
  onClose: () => void;
  onSelect: (selection: ContactPickerSelection) => void;
};

function heading(mode: PickerMode): string {
  return mode === 'agent' ? 'Message agent' : 'Direct message';
}

function searchPlaceholder(mode: PickerMode, tab: AgentPickerTab): string {
  if (mode !== 'agent') return 'Search people…';
  if (tab === 'assets') return 'Search assets…';
  if (tab === 'apps') return 'Search app agents…';
  return 'Search agents and assets…';
}

function emptyText(mode: PickerMode, tab: AgentPickerTab): string {
  if (mode !== 'agent') return 'No people found';
  if (tab === 'assets') return 'No talkable assets';
  if (tab === 'apps') return 'No app agents found';
  return 'No agents found';
}

/** Human age of a cached conversation ("just now", "5m", "3h", "2d", "4w"). */
export { formatPickerAge };

function contactKey(contact: ChatContact): string {
  return String(contact.id || '').trim();
}

/**
 * Portal-parity picker overlay (`ContactPickerOverlay.vue`). Used for both
 * "Message agent" (grouped agents + assets + installed apps) and
 * "Direct message" (flat people list). Selecting a row emits the contact with
 * the optional thread name so the host can start a NEW conversation
 * (`forceNew` / `conversationId: null` semantics); an agent row that has a
 * cached conversation also offers "Open last" to reopen it.
 */
export function ContactPickerOverlay(props: ContactPickerOverlayProps) {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [tab, setTab] = useState<AgentPickerTab>('general');
  /** DM mode only: ignore an existing thread and mint a fresh one. */
  const [startNew, setStartNew] = useState(false);

  // Reset on open so a second launch never shows the previous query/name.
  useEffect(() => {
    if (!props.open) return;
    setQuery('');
    setName('');
    setTab('general');
    setStartNew(false);
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') props.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [props.open, props.onClose]);

  const groups = useMemo<PickerGroup[]>(() => {
    if (props.mode === 'agent' && tab === 'apps') {
      return appPickerGroups(props.apps || []).map((group) => ({
        ...group,
        contacts: filterPickerContacts(group.contacts, query),
      }));
    }
    const pool = filterPickerContacts(
      dedupePickerContacts(pickerPool(props.contacts, props.mode)),
      query,
    );
    return pickerGroups(pool, props.mode, tab);
  }, [props.contacts, props.mode, props.apps, tab, query]);

  // DM mode always yields one group, so an empty pool must still be detected
  // from the row count — otherwise the list renders blank with no explanation.
  const resultCount = useMemo(
    () => groups.reduce((n, group) => n + group.contacts.length, 0),
    [groups],
  );

  const resumable = useMemo(
    () => new Set((props.resumableContactIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    [props.resumableContactIds],
  );

  if (!props.open) return null;

  const agentMode = props.mode === 'agent';

  const startNewChat = (contact: ChatContact) =>
    props.onSelect({
      contact,
      name: name.trim(),
      forceNew: agentMode ? true : startNew,
    });

  return (
    <div className="nexus-chat__picker" role="dialog" aria-modal="true" aria-label={heading(props.mode)}>
      <div className="nexus-chat__picker-backdrop" onClick={props.onClose} />
      <div className="nexus-chat__picker-panel">
        <div className="nexus-chat__picker-head">
          <strong>{heading(props.mode)}</strong>
          <button type="button" className="nexus-chat__picker-close" aria-label="Close" onClick={props.onClose}>
            ×
          </button>
        </div>
        <div className="nexus-chat__picker-body">
          {props.allowName ? (
            <label className="nexus-chat__picker-field">
              <span>Name (optional)</span>
              <input
                type="text"
                value={name}
                maxLength={200}
                autoComplete="off"
                placeholder="Name this conversation"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          ) : null}
          {agentMode ? (
            <div className="nexus-chat__picker-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'general'}
                className={`nexus-chat__picker-tab${tab === 'general' ? ' is-active' : ''}`}
                onClick={() => setTab('general')}
              >
                General
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'assets'}
                className={`nexus-chat__picker-tab${tab === 'assets' ? ' is-active' : ''}`}
                onClick={() => setTab('assets')}
              >
                Assets
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'apps'}
                className={`nexus-chat__picker-tab${tab === 'apps' ? ' is-active' : ''}`}
                onClick={() => setTab('apps')}
              >
                Apps
              </button>
            </div>
          ) : null}
          {props.mode === 'dm' ? (
            <label className="nexus-chat__picker-check">
              <input
                type="checkbox"
                checked={startNew}
                onChange={(event) => setStartNew(event.target.checked)}
              />
              <span>Start a new conversation</span>
            </label>
          ) : null}
          <input
            type="search"
            className="nexus-chat__picker-search"
            value={query}
            placeholder={searchPlaceholder(props.mode, tab)}
            aria-label={searchPlaceholder(props.mode, tab)}
            onChange={(event) => setQuery(event.target.value)}
          />
          {props.error ? (
            <p className="nexus-chat__picker-error" role="alert">
              {props.error}
            </p>
          ) : null}
          {props.permissionDenied?.length && !resultCount ? (
            <div className="nexus-chat__picker-permission" role="status">
              <p>
                This app needs permission to list{' '}
                {props.mode === 'agent' ? 'agents' : 'people'}. Grant it in Nexus to start a
                conversation.
              </p>
              {props.onRequestPermissions ? (
                <button
                  type="button"
                  className="nexus-chat__btn"
                  onClick={props.onRequestPermissions}
                  disabled={props.requestingPermissions}
                >
                  {props.requestingPermissions ? 'Requesting…' : 'Request access'}
                </button>
              ) : null}
              {props.permissionNotice ? (
                <p className="nexus-chat__picker-permission-note">{props.permissionNotice}</p>
              ) : null}
            </div>
          ) : null}
          <ul className="nexus-chat__picker-list" role="listbox">
            {groups.map((group) => (
              <li key={group.id} className="nexus-chat__picker-group">
                {group.label ? (
                  <div className="nexus-chat__picker-group-label">{group.label}</div>
                ) : null}
                <ul className="nexus-chat__picker-group-list">
                  {group.contacts.map((contact) => {
                    const key = contactKey(contact);
                    const last = agentMode ? props.lastByContactId?.[key] : undefined;
                    return (
                      <li key={contact.id} className="nexus-chat__picker-item">
                        <button
                          type="button"
                          role="option"
                          aria-selected="false"
                          className="nexus-chat__picker-row"
                          disabled={props.saving}
                          onClick={() => startNewChat(contact)}
                        >
                          <span className="nexus-chat__picker-avatar">
                            {contact.avatarUrl ? (
                              <CachedAvatarImage
                                src={contact.avatarUrl}
                                alt=""
                                fallback={conversationInitials(contact.name)}
                              />
                            ) : (
                              conversationInitials(contact.name)
                            )}
                          </span>
                          <span className="nexus-chat__picker-name">{contact.name}</span>
                          {props.mode === 'dm' && resumable.has(key) ? (
                            <span className="nexus-chat__picker-tag">Resume</span>
                          ) : null}
                          {contact.type === 'asset_agent' ? (
                            <span className="nexus-chat__picker-tag">Asset</span>
                          ) : null}
                        </button>
                        {agentMode ? (
                          <div className="nexus-chat__picker-row-actions">
                            {last && props.onOpenLast ? (
                              <button
                                type="button"
                                className="nexus-chat__picker-row-action"
                                disabled={props.saving}
                                title={`Open the last conversation (${formatPickerAge(last.updatedAt)})`}
                                onClick={() => props.onOpenLast?.(contact)}
                              >
                                Open last · {formatPickerAge(last.updatedAt)}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="nexus-chat__picker-row-action"
                              disabled={props.saving}
                              title="Start a new conversation"
                              onClick={() => startNewChat(contact)}
                            >
                              New Chat
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
            {!resultCount ? (
              <li className="nexus-chat__picker-empty">{emptyText(props.mode, tab)}</li>
            ) : null}
          </ul>
        </div>
      </div>
    </div>
  );
}
