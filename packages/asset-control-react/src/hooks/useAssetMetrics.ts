import { useEffect, useRef, useState } from 'react'
import type { SeriesPoint } from '@nexus/live-metrics'
import {
  createAssetMetricsClient,
  createBrowserSocket,
  type AssetMetricsClient,
  type AssetSession,
} from '@nexus/asset-control'

export type AssetMetrics = {
  latest: Record<string, number>
  seriesFor: (key: string) => SeriesPoint[]
}

/** Open the live metrics socket once and expose latest values + series. */
export function useAssetMetrics(session: AssetSession): AssetMetrics {
  const [latest, setLatest] = useState<Record<string, number>>({})
  const clientRef = useRef<AssetMetricsClient | null>(null)

  useEffect(() => {
    const url = session.getMetricsSocketUrl()
    if (!url) return
    const client = createAssetMetricsClient({ url, openSocket: createBrowserSocket })
    clientRef.current = client
    client.connect()
    const off = client.subscribe(() => setLatest(client.getLatest()))
    return () => {
      off()
      client.disconnect()
      clientRef.current = null
    }
  }, [session])

  return {
    latest,
    seriesFor: (key) => clientRef.current?.getSeries(key) || [],
  }
}
