import type { WebUiAuth, WebUiAuthHandlers } from './protocol.js'

export type AssetWebUiAuth = {
  state(): WebUiAuth
  set(auth: WebUiAuth): void
  login(payload: { email?: string }): Promise<WebUiAuth>
  verify(payload: { code?: string }): Promise<WebUiAuth>
  logout(): Promise<WebUiAuth>
  subscribe(fn: (auth: WebUiAuth) => void): () => void
}

const ANONYMOUS: WebUiAuth = { mode: 'anonymous' }

/**
 * Auth state machine for the asset webview. The actual 2FA / session minting is
 * the host's job (`WebUiAuthHandlers`); this only tracks the resulting auth and
 * notifies the UI. The asset contact rail is the source of truth: a `user` auth
 * carries the caller's contact roles, a `guest` auth is a temporary contact.
 */
export function createAssetWebUiAuth(input: {
  handlers?: WebUiAuthHandlers
  initial?: WebUiAuth
}): AssetWebUiAuth {
  let current: WebUiAuth = input.initial || ANONYMOUS
  const listeners = new Set<(auth: WebUiAuth) => void>()

  function set(auth: WebUiAuth): void {
    current = auth || ANONYMOUS
    for (const fn of listeners) {
      try {
        fn(current)
      } catch {
        /* listener */
      }
    }
  }

  async function run(fn: () => Promise<WebUiAuth> | WebUiAuth): Promise<WebUiAuth> {
    const next = await fn()
    set(next)
    return current
  }

  return {
    state: () => current,
    set,
    login: (payload) =>
      input.handlers?.login
        ? run(() => input.handlers!.login!(payload))
        : Promise.resolve(current),
    verify: (payload) =>
      input.handlers?.verify
        ? run(() => input.handlers!.verify!(payload))
        : Promise.resolve(current),
    logout: () =>
      input.handlers?.logout
        ? run(() => input.handlers!.logout!())
        : (set(ANONYMOUS), Promise.resolve(current)),
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
