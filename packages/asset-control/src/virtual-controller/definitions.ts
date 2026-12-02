import type { ControlEvent } from '../types.js'

/**
 * Virtual on-screen controller.
 *
 * The browser cannot inject a fake device into `navigator.getGamepads()`, so the
 * virtual pad emits the same raw events a physical pad would. By default it
 * emits **keyboard** events (the `keyboard_wasd` preset), which the asset node's
 * mapping engine already understands for every blueprint. A `controller` mode
 * emits `generic_controller` axis/button events for blueprints that map them.
 */
export type VirtualPadMode = 'keyboard' | 'controller'

export type VirtualPadState = {
  /** Left stick: x = turn, y = forward (up = +1). */
  left: { x: number; y: number }
  /** Right stick: x = camera pan, y = camera tilt. */
  right: { x: number; y: number }
  /** Button id -> pressed. */
  buttons: Record<string, boolean>
}

export type VirtualControllerDefinition = {
  id: 'virtual-generic' | 'virtual-robot' | 'virtual-camera'
  name: string
  mode: VirtualPadMode
  /** Keyboard bindings for the keyboard mode. */
  keys: {
    forward: string
    backward: string
    turnLeft: string
    turnRight: string
    cameraLeft: string
    cameraRight: string
    cameraUp: string
    cameraDown: string
    actionA: string
    actionB: string
    actionC: string
    actionD: string
  }
  /** Controller axis/button indices for the controller mode. */
  controller: {
    forwardAxis: number
    turnAxis: number
    cameraPanAxis: number
    cameraTiltAxis: number
    buttons: Record<string, number>
  }
}

export const VIRTUAL_CONTROLLER_DEFINITIONS: Record<string, VirtualControllerDefinition> = {
  'virtual-robot': {
    id: 'virtual-robot',
    name: 'Robot pad',
    mode: 'keyboard',
    keys: {
      forward: 'KeyW',
      backward: 'KeyS',
      turnLeft: 'KeyA',
      turnRight: 'KeyD',
      cameraLeft: 'ArrowLeft',
      cameraRight: 'ArrowRight',
      cameraUp: 'ArrowUp',
      cameraDown: 'ArrowDown',
      actionA: 'KeyE',
      actionB: 'KeyQ',
      actionC: 'KeyR',
      actionD: 'KeyF',
    },
    controller: {
      forwardAxis: 1,
      turnAxis: 0,
      cameraPanAxis: 2,
      cameraTiltAxis: 3,
      buttons: { actionA: 0, actionB: 1, actionC: 3, actionD: 4 },
    },
  },
  'virtual-generic': {
    id: 'virtual-generic',
    name: 'Generic pad',
    mode: 'keyboard',
    keys: {
      forward: 'KeyW',
      backward: 'KeyS',
      turnLeft: 'KeyA',
      turnRight: 'KeyD',
      cameraLeft: 'ArrowLeft',
      cameraRight: 'ArrowRight',
      cameraUp: 'ArrowUp',
      cameraDown: 'ArrowDown',
      actionA: 'KeyE',
      actionB: 'KeyQ',
      actionC: 'KeyR',
      actionD: 'KeyF',
    },
    controller: {
      forwardAxis: 1,
      turnAxis: 0,
      cameraPanAxis: 2,
      cameraTiltAxis: 3,
      buttons: { actionA: 0, actionB: 1, actionC: 3, actionD: 4 },
    },
  },
  'virtual-camera': {
    id: 'virtual-camera',
    name: 'Camera pad',
    mode: 'keyboard',
    keys: {
      forward: 'ArrowUp',
      backward: 'ArrowDown',
      turnLeft: 'ArrowLeft',
      turnRight: 'ArrowRight',
      cameraLeft: 'ArrowLeft',
      cameraRight: 'ArrowRight',
      cameraUp: 'ArrowUp',
      cameraDown: 'ArrowDown',
      actionA: 'KeyE',
      actionB: 'KeyQ',
      actionC: 'KeyR',
      actionD: 'KeyF',
    },
    controller: {
      forwardAxis: 1,
      turnAxis: 0,
      cameraPanAxis: 2,
      cameraTiltAxis: 3,
      buttons: { actionA: 0, actionB: 1, actionC: 3, actionD: 4 },
    },
  },
}

export function emptyPadState(): VirtualPadState {
  return { left: { x: 0, y: 0 }, right: { x: 0, y: 0 }, buttons: {} }
}

function axisToKey(value: number, negative: string, positive: string, deadzone = 0.3): string | null {
  if (value <= -deadzone) return negative
  if (value >= deadzone) return positive
  return null
}

/**
 * Convert a pad state to raw control events. Only changed keys/buttons are
 * emitted (the caller keeps the previous state).
 */
export function padStateToEvents(
  def: VirtualControllerDefinition,
  state: VirtualPadState,
  previous: VirtualPadState,
  mode: VirtualPadMode = def.mode,
): ControlEvent[] {
  const events: ControlEvent[] = []
  if (mode === 'keyboard') {
    const desired = new Set<string>()
    const fwd = axisToKey(state.left.y, def.keys.backward, def.keys.forward)
    const turn = axisToKey(state.left.x, def.keys.turnLeft, def.keys.turnRight)
    const pan = axisToKey(state.right.x, def.keys.cameraLeft, def.keys.cameraRight)
    const tilt = axisToKey(state.right.y, def.keys.cameraDown, def.keys.cameraUp)
    for (const key of [fwd, turn, pan, tilt]) if (key) desired.add(key)
    for (const [id, pressed] of Object.entries(state.buttons)) {
      if (!pressed) continue
      const key = (def.keys as Record<string, string>)[id]
      if (key) desired.add(key)
    }
    const prevDesired = new Set<string>()
    const pfwd = axisToKey(previous.left.y, def.keys.backward, def.keys.forward)
    const pturn = axisToKey(previous.left.x, def.keys.turnLeft, def.keys.turnRight)
    const ppan = axisToKey(previous.right.x, def.keys.cameraLeft, def.keys.cameraRight)
    const ptilt = axisToKey(previous.right.y, def.keys.cameraDown, def.keys.cameraUp)
    for (const key of [pfwd, pturn, ppan, ptilt]) if (key) prevDesired.add(key)
    for (const [id, pressed] of Object.entries(previous.buttons)) {
      if (!pressed) continue
      const key = (def.keys as Record<string, string>)[id]
      if (key) prevDesired.add(key)
    }
    for (const key of desired) {
      if (!prevDesired.has(key)) events.push({ interfaceType: 'keyboard', control: key, value: 1, source: 'desktop' })
    }
    for (const key of prevDesired) {
      if (!desired.has(key)) events.push({ interfaceType: 'keyboard', control: key, value: 0, source: 'desktop' })
    }
    return events
  }
  // controller mode
  const axes: Array<[number, number]> = [
    [def.controller.turnAxis, state.left.x],
    [def.controller.forwardAxis, state.left.y],
    [def.controller.cameraPanAxis, state.right.x],
    [def.controller.cameraTiltAxis, state.right.y],
  ]
  for (const [index, value] of axes) {
    events.push({ interfaceType: 'generic_controller', control: `controller.axis.${index}`, value, padIndex: 0, source: 'desktop' })
  }
  for (const [id, index] of Object.entries(def.controller.buttons)) {
    const pressed = !!state.buttons[id]
    const before = !!previous.buttons[id]
    if (pressed !== before) {
      events.push({ interfaceType: 'generic_controller', control: `controller.btn.${index}`, value: pressed ? 1 : 0, padIndex: 0, source: 'desktop' })
    }
  }
  return events
}
