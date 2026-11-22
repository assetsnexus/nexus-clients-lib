# @nexus/chat-core

Headless Nexus chat. Framework-free reactive store. AI disclosure is not disableable.

## State

`createNexusChat(...)` returns a store with `subscribe` / `sendMessage` /
`registerTool`. `ChatState.permissionDenied` lists commands the app grant refused
while loading the chat surface (`{ command, message }`); the contact load keeps
going when one command is denied. Render a grant banner from that list and point
the user at your app's OAuth start endpoint with `prompt=consent`.
