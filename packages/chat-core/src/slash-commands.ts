/**
 * Slash commands for the chat composer.
 *
 * A slash command is a short, client-recognised instruction typed into the
 * composer (e.g. `/compact`) that runs an existing chat action instead of being
 * sent to the agent as a message. The registry is deliberately tiny and pure so
 * every surface (chat-vue2, chat-vue3, chat-react, the desktop CLI) shares one
 * parser and one set of handlers — adding a command means registering it here,
 * not teaching each UI a new branch.
 *
 * Commands only ever call the same `NexusChat` methods the UI buttons call, so
 * they inherit the normal server-side RBAC/permission gating of those commands
 * (e.g. `anx.communicate.conversations.compact`). No command bypasses a rail.
 */

/** The subset of `NexusChat` a slash command may use. */
export type SlashCommandChat = {
  compactConversation: (opts: {
    conversationId: string;
    compactPreserveIds?: string[];
  }) => Promise<{ conversationId: string; compacted: boolean }>;
};

export type SlashCommandContext = {
  chat: SlashCommandChat;
  /** Active conversation, or null when the composer has no thread yet. */
  conversationId: string | null;
  /** Set when the composer is posting into a room (rooms have no compaction). */
  roomId?: string | null;
};

export type SlashCommandOutcome =
  | { handled: false }
  | {
      handled: true;
      ok: boolean;
      /** Human-readable result shown in the composer. */
      message?: string;
      /** Stable machine code for callers that want to branch. */
      code?: string;
    };

export type SlashCommand = {
  /** Command name without the leading slash, lowercase (e.g. `compact`). */
  name: string;
  /** One-line description, for a future command palette. */
  description: string;
  /** Whether the command may run inside a room. Defaults to false. */
  allowInRoom?: boolean;
  run: (ctx: SlashCommandContext, args: string[]) => Promise<SlashCommandOutcome>;
};

const registry = new Map<string, SlashCommand>();

/** Register (or replace) a slash command. Names are matched case-insensitively. */
export function registerSlashCommand(command: SlashCommand): void {
  const name = command.name.trim().toLowerCase();
  if (!name) return;
  registry.set(name, { ...command, name });
}

/** Look up a registered command by name (without the slash). */
export function getSlashCommand(name: string): SlashCommand | undefined {
  return registry.get(name.trim().toLowerCase());
}

/** All registered commands, for a palette or help output. */
export function listSlashCommands(): SlashCommand[] {
  return [...registry.values()];
}

/**
 * Parse a composer value as a slash command.
 *
 * Returns `null` for anything that is not a command, so ordinary messages that
 * merely contain a slash (URLs, paths, `/` mid-sentence) are never intercepted.
 * A command must start with `/` immediately followed by a name — no space after
 * the slash — and may carry whitespace-separated arguments.
 */
export function parseSlashCommand(input: string): { name: string; args: string[] } | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const rest = trimmed.slice(1);
  if (!rest || /\s/.test(rest[0])) return null;
  const [name, ...args] = rest.split(/\s+/);
  if (!name) return null;
  return { name: name.toLowerCase(), args };
}

/**
 * Run the slash command in `input`, if it is one.
 *
 * Returns `{ handled: false }` when the input is a normal message so the caller
 * can fall through to `sendMessage`.
 */
export async function runSlashCommand(
  input: string,
  ctx: SlashCommandContext,
): Promise<SlashCommandOutcome> {
  const parsed = parseSlashCommand(input);
  if (!parsed) return { handled: false };
  const command = getSlashCommand(parsed.name);
  if (!command) {
    return {
      handled: true,
      ok: false,
      code: 'UNKNOWN_COMMAND',
      message: `Unknown command: /${parsed.name}`,
    };
  }
  if (ctx.roomId && !command.allowInRoom) {
    return {
      handled: true,
      ok: false,
      code: 'ROOM_UNSUPPORTED',
      message: `/${command.name} is not available in rooms.`,
    };
  }
  return command.run(ctx, parsed.args);
}

// Built-in commands ---------------------------------------------------------

registerSlashCommand({
  name: 'compact',
  description: 'Compact this conversation’s context',
  run: async (ctx) => {
    if (!ctx.conversationId) {
      return {
        handled: true,
        ok: false,
        code: 'NO_CONVERSATION',
        message: 'Open a conversation before compacting.',
      };
    }
    try {
      const result = await ctx.chat.compactConversation({ conversationId: ctx.conversationId });
      return {
        handled: true,
        ok: true,
        message: result.compacted ? 'Older context was folded.' : 'Nothing further to fold.',
      };
    } catch (error) {
      return {
        handled: true,
        ok: false,
        code: 'COMPACT_FAILED',
        message: error instanceof Error ? error.message : 'Compaction failed.',
      };
    }
  },
});
