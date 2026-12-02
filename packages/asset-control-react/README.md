# @nexus/asset-control-react

Mobile-first React UI for `@nexus/asset-control`.

- `RemoteControlApp` — connect wizard (phase A/B) → control screen (phase C).
- `ConnectWizard` — optional edge URL, route list, connect.
- `ControlScreen` — camera, live metrics, operator actions, virtual pad;
  keyboard + gamepad input wired.
- `VirtualControllerPad` — on-screen sticks/buttons (keyboard mode by default).
- `CameraWidget`, `MetricsWidget`, `OperatorActions`.

## Usage

```tsx
import { RemoteControlApp } from '@nexus/asset-control-react'
import '@nexus/asset-control-react/style.css'

<RemoteControlApp
  assetId={assetId}
  assetName={assetName}
  sendCommand={(command, payload) => bridge.sendCommand(command, payload)}
  layout="mobile-landscape"
  onExit={() => …}
/>
```

The control screen is designed at phone-landscape resolution and also works in
a desktop window (the layout stacks the side panel under the camera on narrow
or portrait viewports).
