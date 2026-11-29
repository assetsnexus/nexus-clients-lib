/**
 * Prompt-forwarding rail (framework-free).
 *
 * Any surface (canvas viewer, Nexus OAuth app, portal widget) can hand a prompt
 * to the Nexus chat without knowing how chat is rendered. The chat app
 * registers a forwarder on mount; requests made before that are queued and
 * drained once. The rail only *prefills* the composer — sending stays a user
 * action unless a caller explicitly asks for `send` and the forwarder supports
 * it.
 */

export type ChatPromptTarget = {
  /**
   * Contact / agent id whose thread should be opened. Omit to use the current
   * (or most recent) conversation.
   */
  contactId?: string;
  /** Optional agent id for callers that only know the agent (resolved by the host). */
  agentId?: string;
  /** Client-side preferred agent (e.g. a Nexus app's own app agent). */
  preferredAgentId?: string;
};

export type ChatPromptRequest = ChatPromptTarget & {
  /** Draft text to place in the composer. */
  text: string;
  /** Where the prompt came from (canvas, oauth-app, …) for logs/telemetry. */
  source?: string;
  /** Ask the forwarder to send instead of prefill. Default false. */
  send?: boolean;
};

export type ChatPromptForwarder = (request: ChatPromptRequest) => void | Promise<void>;

const MAX_PENDING = 8;

let forwarder: ChatPromptForwarder | null = null;
let pending: ChatPromptRequest[] = [];

/** Resolve the effective target id for a request (preferred agent wins when set). */
export function resolvePromptTarget(request: ChatPromptRequest): string | undefined {
  const contactId = request.contactId?.trim();
  if (contactId) return contactId;
  const agentId = request.agentId?.trim();
  if (agentId) return agentId;
  const preferred = request.preferredAgentId?.trim();
  return preferred || undefined;
}

/**
 * Register (or clear) the chat-side handler. Registering drains any prompts
 * that arrived while chat was not mounted.
 */
export function registerChatPromptForwarder(next: ChatPromptForwarder | null): () => void {
  forwarder = next;
  if (next) drainPending();
  return () => {
    if (forwarder === next) forwarder = null;
  };
}

function drainPending(): void {
  if (!forwarder) return;
  const queued = pending;
  pending = [];
  for (const request of queued) {
    try {
      void forwarder(request);
    } catch {
      // A bad handler must not break the caller; the prompt is simply dropped.
    }
  }
}

/**
 * Hand a prompt to the chat. Returns whether it was delivered immediately or
 * queued for the chat to mount.
 */
export function forwardChatPrompt(request: ChatPromptRequest): { queued: boolean } {
  const text = typeof request.text === 'string' ? request.text : '';
  if (!text.trim()) return { queued: false };
  const normalized: ChatPromptRequest = {
    ...request,
    text,
    ...(resolvePromptTarget(request) ? { contactId: resolvePromptTarget(request) } : {}),
  };
  if (forwarder) {
    try {
      void forwarder(normalized);
      return { queued: false };
    } catch {
      // Fall through to the queue so a throwing handler is retried on remount.
    }
  }
  pending.push(normalized);
  if (pending.length > MAX_PENDING) pending.shift();
  return { queued: true };
}

export function hasChatPromptForwarder(): boolean {
  return forwarder !== null;
}

/** Test-only reset (also useful for hot reload in dev). */
export function resetChatPromptForwarderForTests(): void {
  forwarder = null;
  pending = [];
}

/**
 * Adapter for the existing `prefillComposer` host rail: opens the target
 * contact (when different) and appends the draft. Never sends.
 */
export function chatPromptToPrefillMessage(request: ChatPromptRequest): {
  type: 'prefillComposer';
  text: string;
  contactId?: string;
} {
  const contactId = resolvePromptTarget(request);
  return contactId
    ? { type: 'prefillComposer', text: request.text, contactId }
    : { type: 'prefillComposer', text: request.text };
}
