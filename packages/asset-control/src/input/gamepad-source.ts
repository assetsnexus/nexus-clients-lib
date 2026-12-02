import type { ControlEvent } from '../types.js'

/** USB / Bluetooth gamepad input source (Gamepad API). */
export type GamepadSource = {
  start(): void
  stop(): void
  /** Number of connected pads seen on the last poll. */
  count(): number
}

export type GamepadSourceOptions = {
  onEvent: (event: ControlEvent) => void
  /** Axis deadzone (default 0.12). */
  deadzone?: number
  /** Poll rate in Hz (default 60). */
  hz?: number
}

type PadSnapshot = {
  axes: number[]
  buttons: boolean[]
}

function interfaceTypeFor(id: string): string {
  const lower = id.toLowerCase()
  if (lower.includes('xbox')) return 'xbox_controller'
  if (lower.includes('playstation') || lower.includes('dualsense') || lower.includes('dualshock')) {
    return 'playstation_controller'
  }
  if (lower.includes('switch')) return 'switch_pro'
  if (lower.includes('wheel')) return 'steering_wheel'
  if (lower.includes('pedal')) return 'pedals'
  if (lower.includes('flight') || lower.includes('joystick')) return 'flight_stick'
  return 'generic_controller'
}

function readPads(): Array<{ index: number; id: string; state: PadSnapshot }> {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return []
  const pads = navigator.getGamepads()
  const out: Array<{ index: number; id: string; state: PadSnapshot }> = []
  for (let i = 0; i < pads.length; i += 1) {
    const pad = pads[i]
    if (!pad || !pad.connected) continue
    out.push({
      index: i,
      id: pad.id || `gamepad-${i}`,
      state: {
        axes: Array.from(pad.axes || []),
        buttons: Array.from(pad.buttons || []).map((b) => !!b.pressed),
      },
    })
  }
  return out
}

export function createGamepadSource(options: GamepadSourceOptions): GamepadSource {
  const deadzone = options.deadzone ?? 0.12
  const hz = options.hz ?? 60
  const previous = new Map<number, PadSnapshot>()
  let timer: ReturnType<typeof setInterval> | null = null
  let connected = 0

  function poll(): void {
    const pads = readPads()
    connected = pads.length
    for (const pad of pads) {
      const iface = interfaceTypeFor(pad.id)
      const prev = previous.get(pad.index)
      const axes = pad.state.axes
      const buttons = pad.state.buttons
      for (let a = 0; a < axes.length; a += 1) {
        const raw = axes[a]
        const value = Math.abs(raw) < deadzone ? 0 : raw
        const before = prev?.axes[a] ?? 0
        if (Math.abs(value - before) > 0.02) {
          options.onEvent({
            interfaceType: iface,
            control: `controller.axis.${a}`,
            value,
            padIndex: pad.index,
            source: 'desktop',
          })
        }
      }
      for (let b = 0; b < buttons.length; b += 1) {
        const pressed = buttons[b]
        const before = prev?.buttons[b] ?? false
        if (pressed !== before) {
          options.onEvent({
            interfaceType: iface,
            control: `controller.btn.${b}`,
            value: pressed ? 1 : 0,
            padIndex: pad.index,
            source: 'desktop',
          })
        }
      }
      previous.set(pad.index, { axes: [...axes], buttons: [...buttons] })
    }
    // Drop pads that disconnected.
    for (const index of [...previous.keys()]) {
      if (!pads.some((p) => p.index === index)) previous.delete(index)
    }
  }

  return {
    start() {
      if (timer) return
      timer = setInterval(poll, Math.max(8, Math.round(1000 / hz)))
    },
    stop() {
      if (timer) clearInterval(timer)
      timer = null
      previous.clear()
    },
    count: () => connected,
  }
}
