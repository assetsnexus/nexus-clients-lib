/**
 * Asset webview host bridge protocol.
 *
 * The webview bundle (e.g. the powerstation reference UI) runs in an iframe and
 * talks to the host through `postMessage`. The host forwards each request to the
 * resolved transport (region command sender or edge display SDK). The protocol
 * is deliberately tiny and pure so it can be unit-tested without a DOM.
 */

export const WEBUI_PROTOCOL = 'anx-webui'

export type WebUiMode = 'edge' | 'region' | 'registry' | 'inline' | 'standalone'

export type WebUiAuthMode = 'anonymous' | 'guest' | 'user'

export type WebUiAuth = {
  mode: WebUiAuthMode
  userId?: string
  orgId?: string
  displayName?: string
  roles?: string[]
  isOwner?: boolean
  /** Guest contacts expire; the UI can show a "log in to keep access" hint. */
  expiresAt?: string | null
}

export type WebUiPresence = {
  reach: 'edge-online' | 'edge-offline' | 'virtual' | 'unknown'
  uiSource?: 'edge' | 'registry'
  hardwareAvailable?: boolean
  message?: string
  uiPath?: string | null
}

export type WebUiContext = {
  assetId: string
  blueprintId?: string
  mode: WebUiMode
  isEdge: boolean
  hasKeyboard: boolean
  locale: string
  locales: string[]
  pages: string[]
  asset: { name?: string; blueprintName?: string }
  presence: WebUiPresence
  auth: WebUiAuth
  /** Blueprint-defined edge public agent face for the chat tab. */
  chatAgentKey?: string
  /** Blueprint/instance title with placeholders (e.g. `My Brand: {assetName}`). */
  title?: string
  portalBaseUrl?: string
  loginUrl?: string
}

export type WebUiCommandResult = {
  ok: boolean
  responseCode: number
  responseObject: unknown
  errorObjects?: Array<{ code?: string; message?: string }>
  message?: string
  code?: string
}

export type WebUiRequestMessage = {
  type: `${typeof WEBUI_PROTOCOL}:request`
  id: string
  command: string
  payload: Record<string, unknown>
}

export type WebUiResponseMessage = {
  type: `${typeof WEBUI_PROTOCOL}:response`
  id: string
  result: WebUiCommandResult
}

export type WebUiInitMessage = {
  type: `${typeof WEBUI_PROTOCOL}:init`
  context: WebUiContext
}

export type WebUiAuthMessage = {
  type: `${typeof WEBUI_PROTOCOL}:auth`
  auth: WebUiAuth
}

export type WebUiQrMessage = {
  type: `${typeof WEBUI_PROTOCOL}:qr`
  id: string
  text: string
}

export type WebUiQrResultMessage = {
  type: `${typeof WEBUI_PROTOCOL}:qr-result`
  id: string
  svg: string | null
}

export type WebUiLoginMessage = {
  type: `${typeof WEBUI_PROTOCOL}:login`
  payload: { email?: string }
}

export type WebUiVerifyMessage = {
  type: `${typeof WEBUI_PROTOCOL}:verify`
  payload: { code?: string }
}

export type WebUiLogoutMessage = {
  type: `${typeof WEBUI_PROTOCOL}:logout`
}

export type WebUiReadyMessage = {
  type: `${typeof WEBUI_PROTOCOL}:ready`
}

export type WebUiInboundMessage =
  | WebUiRequestMessage
  | WebUiLoginMessage
  | WebUiVerifyMessage
  | WebUiLogoutMessage
  | WebUiReadyMessage
  | WebUiQrMessage

export type WebUiOutboundMessage =
  | WebUiInitMessage
  | WebUiResponseMessage
  | WebUiAuthMessage
  | WebUiQrResultMessage

export type WebUiCommandSender = (
  command: string,
  payload?: Record<string, unknown>,
) => Promise<unknown>

/** A normalized transport always returns a `WebUiCommandResult`. */
export type WebUiTransport = (
  command: string,
  payload?: Record<string, unknown>,
) => Promise<WebUiCommandResult>

export type WebUiAuthHandlers = {
  login?: (payload: { email?: string }) => Promise<WebUiAuth> | WebUiAuth
  verify?: (payload: { code?: string }) => Promise<WebUiAuth> | WebUiAuth
  logout?: () => Promise<WebUiAuth> | WebUiAuth
}

export type WebUiQrRenderer = (text: string) => Promise<string | null> | string | null

/** Normalize a raw command result (region envelope, edge SDK, or plain object). */
export function normalizeCommandResult(raw: unknown): WebUiCommandResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, responseCode: 0, responseObject: null }
  }
  const value = raw as Record<string, unknown>
  const responseCode = Number(
    value.responseCode != null ? value.responseCode : value.ok ? 200 : 0,
  )
  const ok =
    value.ok != null ? !!value.ok : responseCode >= 200 && responseCode < 300
  return {
    ok,
    responseCode,
    responseObject:
      value.responseObject != null
        ? value.responseObject
        : value.result != null
          ? value.result
          : value,
    errorObjects: Array.isArray(value.errorObjects)
      ? (value.errorObjects as Array<{ code?: string; message?: string }>)
      : [],
    message: typeof value.message === 'string' ? value.message : undefined,
    code: typeof value.code === 'string' ? value.code : undefined,
  }
}

/** True when the message is a webview → host message this protocol owns. */
export function isWebUiInbound(message: unknown): message is WebUiInboundMessage {
  if (!message || typeof message !== 'object') return false
  const type = (message as { type?: unknown }).type
  return typeof type === 'string' && type.startsWith(`${WEBUI_PROTOCOL}:`)
}

/**
 * Pure reducer for the host side. Given one inbound message, return the
 * outbound reply (if any) and an optional side effect. The host performs the
 * side effect (send a command, run auth) and posts the reply.
 */
export type WebUiHostEffect =
  | { kind: 'command'; id: string; command: string; payload: Record<string, unknown> }
  | { kind: 'login'; payload: { email?: string } }
  | { kind: 'verify'; payload: { code?: string } }
  | { kind: 'logout' }
  | { kind: 'qr'; id: string; text: string }
  | { kind: 'ready' }

export function reduceInbound(message: unknown): WebUiHostEffect | null {
  if (!isWebUiInbound(message)) return null
  switch (message.type) {
    case `${WEBUI_PROTOCOL}:request`:
      return {
        kind: 'command',
        id: message.id,
        command: message.command,
        payload: message.payload || {},
      }
    case `${WEBUI_PROTOCOL}:login`:
      return { kind: 'login', payload: message.payload || {} }
    case `${WEBUI_PROTOCOL}:verify`:
      return { kind: 'verify', payload: message.payload || {} }
    case `${WEBUI_PROTOCOL}:logout`:
      return { kind: 'logout' }
    case `${WEBUI_PROTOCOL}:qr`:
      return { kind: 'qr', id: message.id, text: message.text }
    case `${WEBUI_PROTOCOL}:ready`:
      return { kind: 'ready' }
    default:
      return null
  }
}
