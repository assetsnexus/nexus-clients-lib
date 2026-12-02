import { describe, expect, it } from 'vitest'
import {
  VIRTUAL_CONTROLLER_DEFINITIONS,
  emptyPadState,
  padStateToEvents,
  type VirtualPadState,
} from './definitions.js'

const robot = VIRTUAL_CONTROLLER_DEFINITIONS['virtual-robot']

describe('padStateToEvents (keyboard mode)', () => {
  it('emits KeyW on forward and releases it on return', () => {
    const prev = emptyPadState()
    const forward: VirtualPadState = { ...emptyPadState(), left: { x: 0, y: 1 } }
    const down = padStateToEvents(robot, forward, prev)
    expect(down).toContainEqual({ interfaceType: 'keyboard', control: 'KeyW', value: 1, source: 'desktop' })

    const up = padStateToEvents(robot, emptyPadState(), forward)
    expect(up).toContainEqual({ interfaceType: 'keyboard', control: 'KeyW', value: 0, source: 'desktop' })
  })

  it('emits turn keys for the left stick x axis', () => {
    const events = padStateToEvents(robot, { ...emptyPadState(), left: { x: -1, y: 0 } }, emptyPadState())
    expect(events).toContainEqual({ interfaceType: 'keyboard', control: 'KeyA', value: 1, source: 'desktop' })
  })

  it('emits action keys for pressed buttons', () => {
    const events = padStateToEvents(robot, { ...emptyPadState(), buttons: { actionA: true } }, emptyPadState())
    expect(events).toContainEqual({ interfaceType: 'keyboard', control: 'KeyE', value: 1, source: 'desktop' })
  })

  it('does not re-emit unchanged keys', () => {
    const state: VirtualPadState = { ...emptyPadState(), left: { x: 0, y: 1 } }
    expect(padStateToEvents(robot, state, state)).toEqual([])
  })
})

describe('padStateToEvents (controller mode)', () => {
  it('emits generic_controller axes', () => {
    const events = padStateToEvents(
      robot,
      { ...emptyPadState(), left: { x: 0, y: 1 } },
      emptyPadState(),
      'controller',
    )
    expect(events).toContainEqual({
      interfaceType: 'generic_controller',
      control: 'controller.axis.1',
      value: 1,
      padIndex: 0,
      source: 'desktop',
    })
  })
})
