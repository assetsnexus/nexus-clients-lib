# @nexus/asset-control

Headless, framework-free asset remote-control client.

- **Session**: connect (edge discovery → health probe → stream session token →
  session create), resume on refresh, disconnect.
- **Control**: invoke region actions, publish raw control events to the asset
  node (`/api/streams/control`).
- **Input**: keyboard source (desktop testing + mobile hardware keyboards),
  USB/Bluetooth gamepad source (Gamepad API), virtual on-screen pad.
- **Camera**: camera list + MJPEG URL + PTZ.
- **Metrics**: live metrics socket → `@nexus/live-metrics` store.
- **Badge**: `deriveAssetBadge` (green = twin online, blue = registry online /
  twin offline, gray = otherwise).

## Usage

```ts
import { createAssetSession, createBrowserFetch, createBrowserSocket } from '@nexus/asset-control'

const session = createAssetSession({
  assetId: '1794883978497-tx71vv886',
  sendCommand: (command, payload) => bridge.sendCommand(command, payload),
  fetchJson: createBrowserFetch(),
  openSocket: createBrowserSocket,
  edgeUrl: 'https://edge.example.com:28680', // optional; auto-discovered when empty
})

await session.connect()
await session.publishEvents([{ interfaceType: 'keyboard', control: 'KeyW', value: 1 }])
```

The asset node's mapping engine maps raw input (`KeyW`, `controller.axis.1`)
to actions, exactly like the portal. The client does not need to re-implement
the mapping.
