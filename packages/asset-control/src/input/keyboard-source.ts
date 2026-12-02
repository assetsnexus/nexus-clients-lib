import type { ControlEvent } from '../types.js'

/**
 * Keyboard input source.
 *
 * Sends raw keyboard events (`interfaceType: 'keyboard'`, `control: 'KeyW'`,
 * `value: 1|0`). The asset node's mapping engine maps them to actions
 * (`KeyW -> forward -> mqtt:forward`), exactly like the portal.
 */
export type KeyboardSource = {
  start(): void
  stop(): void
  /** True while any mapped key is held. */
  isActive(): boolean
}

export type KeyboardSourceOptions = {
  /** Element to listen on (defaults to window). */
  target?: EventTarget | null
  /** Called for each keydown/keyup. */
  onEvent: (event: ControlEvent) => void
  /** Keys to capture (defaults to the WASD/arrow/action set). */
  keys?: string[]
}

export const DEFAULT_KEYBOARD_KEYS = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'KeyG',
  'KeyT',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]

export function createKeyboardSource(options: KeyboardSourceOptions): KeyboardSource {
  const keys = new Set(options.keys || DEFAULT_KEYBOARD_KEYS)
  const held = new Set<string>()
  let target: EventTarget | null = null

  function onKeyDown(ev: Event): void {
    const e = ev as KeyboardEvent
    if (!keys.has(e.code)) return
    if (e.repeat) return
    // Do not steal typing from inputs.
    const el = e.target as HTMLElement | null
    const tag = el?.tagName?.toLowerCase()
    if (tag === 'input' || tag === 'textarea' || el?.isContentEditable) return
    held.add(e.code)
    e.preventDefault()
    options.onEvent({ interfaceType: 'keyboard', control: e.code, value: 1, source: 'desktop' })
  }

  function onKeyUp(ev: Event): void {
    const e = ev as KeyboardEvent
    if (!keys.has(e.code)) return
    if (!held.has(e.code)) return
    held.delete(e.code)
    options.onEvent({ interfaceType: 'keyboard', control: e.code, value: 0, source: 'desktop' })
  }

  function releaseAll(): void {
    for (const code of held) {
      options.onEvent({ interfaceType: 'keyboard', control: code, value: 0, source: 'desktop' })
    }
    held.clear()
  }

  return {
    start() {
      target = options.target || (typeof window !== 'undefined' ? window : null)
      if (!target) return
      target.addEventListener('keydown', onKeyDown)
      target.addEventListener('keyup', onKeyUp)
      if (typeof window !== 'undefined') window.addEventListener('blur', releaseAll)
    },
    stop() {
      if (target) {
        target.removeEventListener('keydown', onKeyDown)
        target.removeEventListener('keyup', onKeyUp)
      }
      if (typeof window !== 'undefined') window.removeEventListener('blur', releaseAll)
      releaseAll()
      target = null
    },
    isActive: () => held.size > 0,
  }
}
