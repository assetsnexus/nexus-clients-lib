import {
  WEBUI_PROTOCOL,
  normalizeCommandResult,
  reduceInbound,
  type WebUiAuth,
  type WebUiAuthHandlers,
  type WebUiContext,
  type WebUiTransport,
  type WebUiQrRenderer,
} from './protocol.js'
import { createAssetWebUiAuth, type AssetWebUiAuth } from './auth.js'

export type MountAssetWebUiOptions = {
  /** Element that receives the iframe. */
  container: HTMLElement
  /** Bundle URL (region-hosted or edge cache). */
  uiUrl?: string
  /** Inline HTML (tests / dev). Takes precedence over `uiUrl`. */
  inlineHtml?: string
  context: WebUiContext
  /** Command transport (region sender or edge display). */
  transport: WebUiTransport
  auth?: WebUiAuthHandlers
  /** Optional QR renderer; the edge host fetches `/kiosk/qr`. */
  renderQr?: WebUiQrRenderer
  /** Called when the webview asks to open an external link (contracts/jobs). */
  openExternal?: (url: string) => void
  /** iframe sandbox; defaults to scripts + same-origin. */
  sandbox?: string
}

export type MountedAssetWebUi = {
  iframe: HTMLIFrameElement
  auth: AssetWebUiAuth
  setAuth(auth: WebUiAuth): void
  setContext(patch: Partial<WebUiContext>): void
  reload(): void
  destroy(): void
}

/**
 * Mount an asset webview bundle in an iframe and bridge its `postMessage`
 * requests to the host transport. This is the only DOM-coupled part of the
 * rail; the protocol reducer is pure and unit-tested separately.
 */
export function mountAssetWebUi(options: MountAssetWebUiOptions): MountedAssetWebUi {
  const { container } = options
  let context: WebUiContext = { ...options.context }
  const auth = createAssetWebUiAuth({ handlers: options.auth, initial: context.auth })

  const iframe = document.createElement('iframe')
  iframe.className = 'anx-asset-webui'
  iframe.title = context.asset?.name || 'Asset UI'
  iframe.setAttribute(
    'sandbox',
    options.sandbox || 'allow-scripts allow-same-origin allow-forms allow-popups',
  )
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = '0'
  if (options.inlineHtml) iframe.srcdoc = options.inlineHtml
  else if (options.uiUrl) iframe.src = options.uiUrl

  let destroyed = false

  function post(message: unknown): void {
    if (destroyed) return
    try {
      iframe.contentWindow?.postMessage(message, '*')
    } catch {
      /* ignore */
    }
  }

  function sendInit(): void {
    post({ type: `${WEBUI_PROTOCOL}:init`, context })
  }

  function sendAuth(next: WebUiAuth): void {
    context = { ...context, auth: next }
    post({ type: `${WEBUI_PROTOCOL}:auth`, auth: next })
  }

  auth.subscribe(sendAuth)

  async function onMessage(event: MessageEvent): Promise<void> {
    if (destroyed) return
    if (event.source && event.source !== iframe.contentWindow) return
    const effect = reduceInbound(event.data)
    if (!effect) return
    switch (effect.kind) {
      case 'ready':
        sendInit()
        return
      case 'command': {
        const result = normalizeCommandResult(
          await options.transport(effect.command, effect.payload),
        )
        post({ type: `${WEBUI_PROTOCOL}:response`, id: effect.id, result })
        return
      }
      case 'login': {
        const next = await auth.login(effect.payload)
        sendAuth(next)
        return
      }
      case 'verify': {
        const next = await auth.verify(effect.payload)
        sendAuth(next)
        return
      }
      case 'logout': {
        const next = await auth.logout()
        sendAuth(next)
        return
      }
      case 'qr': {
        let svg: string | null = null
        try {
          svg = options.renderQr ? await options.renderQr(effect.text) : null
        } catch {
          svg = null
        }
        post({ type: `${WEBUI_PROTOCOL}:qr-result`, id: effect.id, svg })
        return
      }
      default:
        return
    }
  }

  window.addEventListener('message', onMessage)
  iframe.addEventListener('load', sendInit)
  container.appendChild(iframe)

  return {
    iframe,
    auth,
    setAuth(next) {
      auth.set(next)
    },
    setContext(patch) {
      context = { ...context, ...patch }
      sendInit()
    },
    reload() {
      if (options.inlineHtml) iframe.srcdoc = options.inlineHtml
      else if (options.uiUrl) iframe.src = options.uiUrl
    },
    destroy() {
      destroyed = true
      window.removeEventListener('message', onMessage)
      iframe.remove()
    },
  }
}
