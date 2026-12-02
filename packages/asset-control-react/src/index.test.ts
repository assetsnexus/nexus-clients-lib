import { describe, expect, it } from 'vitest'
import { RemoteControlApp, VirtualControllerPad, ConnectWizard, ControlScreen } from './index.js'

describe('@nexus/asset-control-react exports', () => {
  it('exports the remote-control components', () => {
    expect(typeof RemoteControlApp).toBe('function')
    expect(typeof ConnectWizard).toBe('function')
    expect(typeof ControlScreen).toBe('function')
    expect(typeof VirtualControllerPad).toBe('function')
  })
})
