import { useEffect, useState } from 'react'

export type GamepadState = { axes: number[]; buttons: boolean[] }

/**
 * First connected gamepad's live state, for animating the on-screen controller.
 * Polled at ~20 Hz (visualization only; the input source sends the events).
 */
export function useGamepadState(): GamepadState | null {
  const [state, setState] = useState<GamepadState | null>(null)

  useEffect(() => {
    const read = () => {
      const pads =
        typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
          ? navigator.getGamepads()
          : []
      const pad = Array.from(pads).find((p) => p && p.connected)
      if (!pad) {
        setState(null)
        return
      }
      setState({
        axes: Array.from(pad.axes || []),
        buttons: Array.from(pad.buttons || []).map((b) => !!b.pressed),
      })
    }
    read()
    const timer = setInterval(read, 50)
    return () => clearInterval(timer)
  }, [])

  return state
}
