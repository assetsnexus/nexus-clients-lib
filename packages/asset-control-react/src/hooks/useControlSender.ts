import { useCallback, useEffect, useRef } from 'react'
import type { AssetSession, ControlEvent } from '@nexus/asset-control'

/** Batch control events and flush them at ~20 Hz to avoid flooding the edge. */
export function useControlSender(session: AssetSession): (events: ControlEvent[]) => void {
  const queue = useRef<ControlEvent[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    const events = queue.current
    queue.current = []
    if (events.length) void session.publishEvents(events)
  }, [session])

  const send = useCallback(
    (events: ControlEvent[]) => {
      if (!events.length) return
      queue.current.push(...events)
      if (!timer.current) timer.current = setTimeout(flush, 50)
    },
    [flush],
  )

  useEffect(() => () => flush(), [flush])

  return send
}
