import React, { useCallback, useRef, useState } from 'react'
import type { ControlCatalog, ControlEvent } from '@nexus/asset-control'

export type VirtualControllerPadProps = {
  onEvents: (events: ControlEvent[]) => void
  /** `xbox` = fixed Xbox layout; `auto` = controls generated from the blueprint. */
  mode?: 'xbox' | 'auto'
  catalog?: ControlCatalog | null
  /** Auto mode fallback: invoke an action directly. */
  onInvoke?: (actionId: string, value?: number) => void
  /** Live state from a real gamepad, for visualization. */
  externalState?: { axes: number[]; buttons: boolean[] } | null
  /** Show small action labels on the controls. */
  showLabels?: boolean
}

const IFACE = 'xbox_controller'
const PAD = 0

function clamp(value: number): number {
  return Math.max(-1, Math.min(1, value))
}

function axisEvents(axes: Array<[number, number]>): ControlEvent[] {
  return axes.map(([index, value]) => ({
    interfaceType: IFACE,
    control: `controller.axis.${index}`,
    value,
    padIndex: PAD,
    source: 'desktop',
  }))
}

function buttonEvent(index: number, pressed: boolean): ControlEvent {
  return {
    interfaceType: IFACE,
    control: `controller.btn.${index}`,
    value: pressed ? 1 : 0,
    padIndex: PAD,
    source: 'desktop',
  }
}

export function VirtualControllerPad(props: VirtualControllerPadProps): React.ReactElement {
  if (props.mode === 'auto') {
    return <AutoPad catalog={props.catalog ?? null} onEvents={props.onEvents} onInvoke={props.onInvoke} showLabels={props.showLabels ?? true} />
  }
  return <XboxPad onEvents={props.onEvents} externalState={props.externalState ?? null} showLabels={props.showLabels ?? true} />
}

/* ------------------------------------------------------------------ */
/* Xbox layout                                                         */
/* ------------------------------------------------------------------ */

function XboxPad({
  onEvents,
  externalState,
  showLabels,
}: {
  onEvents: (events: ControlEvent[]) => void
  externalState: { axes: number[]; buttons: boolean[] } | null
  showLabels: boolean
}): React.ReactElement {
  const [left, setLeft] = useState({ x: 0, y: 0 })
  const [right, setRight] = useState({ x: 0, y: 0 })
  const [pressed, setPressed] = useState<Record<number, boolean>>({})
  const prevAxes = useRef<Record<number, number>>({})

  const sendAxes = useCallback(
    (axes: Array<[number, number]>) => {
      const changed = axes.filter(([index, value]) => Math.abs((prevAxes.current[index] ?? 0) - value) > 0.02)
      if (!changed.length) return
      for (const [index, value] of changed) prevAxes.current[index] = value
      onEvents(axisEvents(changed))
    },
    [onEvents],
  )

  const moveLeft = (value: { x: number; y: number }) => {
    setLeft(value)
    sendAxes([
      [0, value.x],
      [1, value.y],
    ])
  }
  const moveRight = (value: { x: number; y: number }) => {
    setRight(value)
    sendAxes([
      [2, value.x],
      [3, value.y],
    ])
  }

  const press = (index: number, down: boolean) => {
    setPressed((current) => ({ ...current, [index]: down }))
    onEvents([buttonEvent(index, down)])
  }

  const leftView = externalState ? { x: externalState.axes[0] ?? 0, y: externalState.axes[1] ?? 0 } : left
  const rightView = externalState ? { x: externalState.axes[2] ?? 0, y: externalState.axes[3] ?? 0 } : right
  const isDown = (index: number) => (externalState ? !!externalState.buttons[index] : !!pressed[index])

  return (
    <div className="nac-ctl">
      <div className="nac-ctl-top-left">
        <PadButton index={4} label="LB" down={isDown(4)} onPress={press} showLabels={showLabels} />
        <PadButton index={5} label="RB" down={isDown(5)} onPress={press} showLabels={showLabels} />
      </div>
      <div className="nac-ctl-top-right">
        <PadButton index={6} label="LT" down={isDown(6)} onPress={press} showLabels={showLabels} />
        <PadButton index={7} label="RT" down={isDown(7)} onPress={press} showLabels={showLabels} />
      </div>

      <div className="nac-ctl-left">
        <DPad onPress={press} isDown={isDown} showLabels={showLabels} />
        <Stick value={leftView} onChange={moveLeft} label={showLabels ? 'Move' : undefined} />
      </div>

      <div className="nac-ctl-right">
        <div className="nac-ctl-face">
          <PadButton index={3} label="Y" down={isDown(3)} onPress={press} showLabels={showLabels} className="is-y" />
          <div className="nac-ctl-face-row">
            <PadButton index={2} label="X" down={isDown(2)} onPress={press} showLabels={showLabels} className="is-x" />
            <PadButton index={1} label="B" down={isDown(1)} onPress={press} showLabels={showLabels} className="is-b" />
          </div>
          <PadButton index={0} label="A" down={isDown(0)} onPress={press} showLabels={showLabels} className="is-a" />
        </div>
        <Stick value={rightView} onChange={moveRight} label={showLabels ? 'Camera' : undefined} />
      </div>

      <div className="nac-ctl-center">
        <PadButton index={8} label="Back" down={isDown(8)} onPress={press} showLabels={showLabels} />
        <PadButton index={9} label="Start" down={isDown(9)} onPress={press} showLabels={showLabels} />
      </div>
    </div>
  )
}

function Stick({
  value,
  onChange,
  label,
}: {
  value: { x: number; y: number }
  onChange: (value: { x: number; y: number }) => void
  label?: string
}): React.ReactElement {
  const ref = useRef<HTMLDivElement | null>(null)
  const dragging = useRef(false)

  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect) return
    const x = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1)
    const y = clamp(-(((event.clientY - rect.top) / rect.height) * 2 - 1))
    onChange({ x, y })
  }

  return (
    <div
      className="nac-ctl-stick"
      ref={ref}
      onPointerDown={(event) => {
        dragging.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        move(event)
      }}
      onPointerMove={(event) => {
        if (dragging.current) move(event)
      }}
      onPointerUp={(event) => {
        dragging.current = false
        try {
          event.currentTarget.releasePointerCapture(event.pointerId)
        } catch {
          /* ignore */
        }
        onChange({ x: 0, y: 0 })
      }}
      onPointerCancel={() => {
        dragging.current = false
        onChange({ x: 0, y: 0 })
      }}
    >
      <div
        className="nac-ctl-stick-knob"
        style={{ transform: `translate(${value.x * 34}px, ${-value.y * 34}px)` }}
      />
      {label ? <span className="nac-ctl-label">{label}</span> : null}
    </div>
  )
}

function DPad({
  onPress,
  isDown,
  showLabels,
}: {
  onPress: (index: number, down: boolean) => void
  isDown: (index: number) => boolean
  showLabels: boolean
}): React.ReactElement {
  return (
    <div className="nac-ctl-dpad">
      <PadButton index={12} label="▲" down={isDown(12)} onPress={onPress} showLabels={showLabels} className="is-dpad is-up" />
      <PadButton index={14} label="◀" down={isDown(14)} onPress={onPress} showLabels={showLabels} className="is-dpad is-left" />
      <PadButton index={15} label="▶" down={isDown(15)} onPress={onPress} showLabels={showLabels} className="is-dpad is-right" />
      <PadButton index={13} label="▼" down={isDown(13)} onPress={onPress} showLabels={showLabels} className="is-dpad is-down" />
    </div>
  )
}

function PadButton({
  index,
  label,
  down,
  onPress,
  showLabels,
  className = '',
}: {
  index: number
  label: string
  down: boolean
  onPress: (index: number, down: boolean) => void
  showLabels: boolean
  className?: string
}): React.ReactElement {
  return (
    <button
      type="button"
      className={`nac-ctl-btn ${className} ${down ? 'is-pressed' : ''}`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        onPress(index, true)
      }}
      onPointerUp={() => onPress(index, false)}
      onPointerCancel={() => onPress(index, false)}
      onPointerLeave={() => onPress(index, false)}
      title={label}
    >
      {showLabels ? label : ''}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* Auto layout (generated from the blueprint)                          */
/* ------------------------------------------------------------------ */

type AutoControl = {
  key: string
  label: string
  kind: 'button' | 'axis'
  axisIndex?: number
  buttonIndex?: number
}

function buildAutoControls(catalog: ControlCatalog | null): AutoControl[] {
  if (!catalog) return []
  const mappings = catalog.controllerMappings as Record<string, unknown>
  const virtualControllers = Array.isArray(mappings.virtualControllers)
    ? (mappings.virtualControllers as Array<Record<string, unknown>>)
    : []
  const vc = virtualControllers[0]
  if (vc) {
    const controls: AutoControl[] = []
    const axes = Array.isArray(vc.axes) ? (vc.axes as Array<Record<string, unknown>>) : []
    for (const axis of axes.slice(0, 4)) {
      const id = Number(axis.id)
      if (!Number.isFinite(id)) continue
      controls.push({
        key: `axis:${id}`,
        label: String(axis.label || axis.actionKey || `Axis ${id}`),
        kind: 'axis',
        axisIndex: id,
      })
    }
    const buttons = Array.isArray(vc.buttons) ? (vc.buttons as Array<Record<string, unknown>>) : []
    for (const button of buttons.slice(0, 8)) {
      const id = Number(button.id)
      if (!Number.isFinite(id)) continue
      controls.push({
        key: `btn:${id}`,
        label: String(button.label || button.actionKey || `Button ${id}`),
        kind: 'button',
        buttonIndex: id,
      })
    }
    if (controls.length) return controls
  }
  // Fallback: the active operation mode's actions.
  const modes = catalog.operationModes || []
  const mode = modes.find((m) => m.id === catalog.defaultModeId) || modes[0]
  const actions = (mode?.actions || {}) as Record<string, { label?: string; kind?: string }>
  const controls: AutoControl[] = []
  for (const [actionKey, entry] of Object.entries(actions)) {
    if (controls.length >= 12) break
    controls.push({
      key: `action:${actionKey}`,
      label: entry.label || actionKey,
      kind: entry.kind === 'axis' ? 'axis' : 'button',
    })
  }
  if (controls.length) return controls
  // Last resort: the action list.
  return (catalog.actions || []).slice(0, 12).map((action) => ({
    key: `action:${action.id}`,
    label: action.label || action.id,
    kind: 'button' as const,
  }))
}

function AutoPad({
  catalog,
  onEvents,
  onInvoke,
  showLabels,
}: {
  catalog: ControlCatalog | null
  onEvents: (events: ControlEvent[]) => void
  onInvoke?: (actionId: string, value?: number) => void
  showLabels: boolean
}): React.ReactElement {
  const controls = buildAutoControls(catalog)
  const [pressed, setPressed] = useState<Record<string, boolean>>({})
  const [axisValues, setAxisValues] = useState<Record<string, number>>({})

  const press = (control: AutoControl, down: boolean) => {
    setPressed((current) => ({ ...current, [control.key]: down }))
    if (control.buttonIndex != null) {
      onEvents([buttonEvent(control.buttonIndex, down)])
    } else if (control.key.startsWith('action:')) {
      if (down) onInvoke?.(control.key.slice('action:'.length))
    }
  }

  const moveAxis = (control: AutoControl, value: number) => {
    setAxisValues((current) => ({ ...current, [control.key]: value }))
    if (control.axisIndex != null) {
      onEvents([{ interfaceType: IFACE, control: `controller.axis.${control.axisIndex}`, value, padIndex: PAD, source: 'desktop' }])
    } else if (control.key.startsWith('action:')) {
      onInvoke?.(control.key.slice('action:'.length), value)
    }
  }

  if (!controls.length) {
    return <div className="nac-ctl nac-ctl-auto-empty nac-muted">No controller-mapped actions</div>
  }

  return (
    <div className="nac-ctl nac-ctl-auto">
      {controls.map((control) =>
        control.kind === 'axis' ? (
          <label key={control.key} className="nac-ctl-auto-axis">
            {showLabels ? <span className="nac-ctl-label">{control.label}</span> : null}
            <input
              type="range"
              min={-1}
              max={1}
              step={0.05}
              value={axisValues[control.key] ?? 0}
              onChange={(event) => moveAxis(control, Number(event.target.value))}
            />
          </label>
        ) : (
          <button
            key={control.key}
            type="button"
            className={`nac-ctl-btn nac-ctl-auto-btn ${pressed[control.key] ? 'is-pressed' : ''}`}
            onPointerDown={() => press(control, true)}
            onPointerUp={() => press(control, false)}
            onPointerCancel={() => press(control, false)}
            onPointerLeave={() => press(control, false)}
          >
            {showLabels ? control.label : ''}
          </button>
        ),
      )}
    </div>
  )
}
