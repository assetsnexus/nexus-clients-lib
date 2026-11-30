/**
 * Commands the chat surface needs, grouped by capability.
 *
 * A host declares these on its OAuth2 app so the chat's features work. The
 * `voice` group is TTS/STT (speak a turn, dictation, live STT); `chat`,
 * `directory` and `files` cover the rest. A host that wants the whole surface
 * can request `chatCommandsFor('chat', 'directory', 'voice', 'files')`.
 *
 * Keep this list in sync with the commands the chat actually sends: a missing
 * command is a runtime "Command not allowed for this OAuth2 app grant".
 */
export const CHAT_COMMAND_CAPABILITIES = {
  /** Send and read conversations. */
  chat: [
    'anx.communicate.conversations.list',
    'anx.communicate.conversations.create',
    'anx.communicate.conversations.get',
    'anx.communicate.conversations.messages.list',
    'anx.communicate.message.send',
    'anx.communicate.stream-init',
    'anx.communicate.client-tool.result',
  ],
  /** The agent/contact directory behind the "Message agent" and DM pickers. */
  directory: [
    'anx.communicate.contacts.list',
    'anx.communicate.contacts.asset-agents.list',
    'anx.ai-agents.virtual-employees.list',
    'anx.ai-agents.virtual-employees.list-public',
  ],
  /** Text-to-speech and speech-to-text (speak a turn, dictation, live STT). */
  voice: [
    'anx.inference.tts.create',
    'anx.inference.tts.voices.list',
    'anx.inference.stt.create',
    'anx.inference.stt.get',
    'anx.inference.stt.live-session.create',
    'anx.inference.stt.models.list',
    'anx.inference.workloads.get',
  ],
  /** Attachments upload into the user's Nexus storage. */
  files: [
    'anx.file.upload-init',
    'anx.file.upload-complete',
    'anx.file.upload-complete-presign',
    'anx.storage.presign.put',
  ],
} as const;

export type ChatCommandCapability = keyof typeof CHAT_COMMAND_CAPABILITIES;

/** Flatten one or more capabilities into a de-duplicated command list. */
export function chatCommandsFor(...capabilities: ChatCommandCapability[]): string[] {
  const out = new Set<string>();
  for (const capability of capabilities) {
    for (const command of CHAT_COMMAND_CAPABILITIES[capability]) out.add(command);
  }
  return [...out];
}
