import { describe, expect, it } from 'vitest'
import {
  WEBUI_PROTOCOL,
  isWebUiInbound,
  normalizeCommandResult,
  reduceInbound,
} from './protocol.js'
import { resolveLocale, createTranslator, ASSET_WEBUI_LOCALES } from './i18n.js'
import { createAssetWebUiAuth } from './auth.js'
import { formatMetric, metricDisplay } from './format.js'
import {
  createAssetWebUiTransport,
  createRegionTransport,
  isMetricsStateCommand,
  resolveTransport,
} from './transport.js'
import {
  parseMetricKey,
  normalizeLatest,
  seriesFor,
  sumMeters,
  valueForMeterPhase,
  valueForMeterTotal,
  unitForMetric,
} from './metrics.js'
import { flowStyle, flowColor, flowWire, flowArrowDef, seriesElementState, svgBox } from './topology.js'
import { batteryBankSummary } from './battery.js'
import {
  buildDailySeries,
  buildEnergyStats,
  buildPrognosis,
  estimateMonth,
  supplyMix,
} from './stats.js'
import { createLivePoller } from './live.js'
import { interfaceHealth, networkCandidates, activateNetworkPayload } from './interfaces.js'

describe('normalizeCommandResult', () => {
  it('reads a region envelope', () => {
    const result = normalizeCommandResult({
      responseCode: 200,
      responseObject: { value: 1 },
    })
    expect(result.ok).toBe(true)
    expect(result.responseCode).toBe(200)
    expect(result.responseObject).toEqual({ value: 1 })
  })

  it('reads an edge SDK result', () => {
    const result = normalizeCommandResult({ ok: true, values: { a: 1 } })
    expect(result.ok).toBe(true)
    expect(result.responseObject).toEqual({ ok: true, values: { a: 1 } })
  })

  it('treats a non-object as a failure', () => {
    expect(normalizeCommandResult(null).ok).toBe(false)
  })
})

describe('reduceInbound', () => {
  it('maps a command request', () => {
    const effect = reduceInbound({
      type: `${WEBUI_PROTOCOL}:request`,
      id: 'r1',
      command: 'anx.asset.metrics.pull',
      payload: { keys: ['a'] },
    })
    expect(effect).toEqual({
      kind: 'command',
      id: 'r1',
      command: 'anx.asset.metrics.pull',
      payload: { keys: ['a'] },
    })
  })

  it('maps login, verify, logout, qr and ready', () => {
    expect(reduceInbound({ type: `${WEBUI_PROTOCOL}:login`, payload: { email: 'a@b.c' } })).toEqual({
      kind: 'login',
      payload: { email: 'a@b.c' },
    })
    expect(reduceInbound({ type: `${WEBUI_PROTOCOL}:verify`, payload: { code: '123' } })).toEqual({
      kind: 'verify',
      payload: { code: '123' },
    })
    expect(reduceInbound({ type: `${WEBUI_PROTOCOL}:logout` })).toEqual({ kind: 'logout' })
    expect(reduceInbound({ type: `${WEBUI_PROTOCOL}:qr`, id: 'q1', text: 'x' })).toEqual({
      kind: 'qr',
      id: 'q1',
      text: 'x',
    })
    expect(reduceInbound({ type: `${WEBUI_PROTOCOL}:ready` })).toEqual({ kind: 'ready' })
  })

  it('ignores foreign messages', () => {
    expect(isWebUiInbound({ type: 'other:thing' })).toBe(false)
    expect(reduceInbound({ type: 'other:thing' })).toBeNull()
    expect(reduceInbound(null)).toBeNull()
  })
})

describe('formatMetric', () => {
  it('scales energy to the readable prefix', () => {
    expect(formatMetric(857722, 'kWh')).toBe('857.7 MWh')
    expect(formatMetric(857722000, 'Wh')).toBe('857.7 MWh')
    expect(formatMetric(12.5, 'kWh')).toBe('12.5 kWh')
    expect(formatMetric(0.5, 'kWh')).toBe('500 Wh')
  })

  it('scales power and voltage', () => {
    expect(formatMetric(1500, 'W')).toBe('1.5 kW')
    expect(formatMetric(2_500_000, 'W')).toBe('2.5 MW')
    expect(formatMetric(230, 'V')).toBe('230 V')
    expect(formatMetric(11000, 'V')).toBe('11 kV')
  })

  it('scales small currents', () => {
    expect(formatMetric(0.5, 'A')).toBe('500 mA')
    expect(formatMetric(0.0005, 'A')).toBe('500 µA')
    expect(formatMetric(12.5, 'A')).toBe('12.5 A')
  })

  it('handles null and unknown units', () => {
    expect(formatMetric(null, 'W')).toBe('—')
    expect(formatMetric(42, 'rpm')).toBe('42 rpm')
    expect(formatMetric(42)).toBe('42')
  })

  it('keeps the unit when fixedUnit is set', () => {
    expect(formatMetric(0, 'kWh', { digits: 1, fixedUnit: true })).toBe('0.0 kWh')
    expect(formatMetric(7580, 'kWh', { digits: 1, fixedUnit: true })).toBe('7580.0 kWh')
    expect(formatMetric(7580, 'kWh', { fixedUnit: true })).toBe('7,580 kWh')
  })
})

describe('metricDisplay', () => {
  it('reports loading, error, empty and ready states', () => {
    expect(metricDisplay({ value: 1, unit: 'W', loading: true })).toEqual({ text: '…', state: 'loading' })
    expect(metricDisplay({ value: 1, unit: 'W', error: 'boom' })).toEqual({ text: '!', state: 'error' })
    expect(metricDisplay({ value: null, unit: 'W' })).toEqual({ text: '—', state: 'empty' })
    expect(metricDisplay({ value: 1500, unit: 'W' })).toEqual({ text: '1.5 kW', state: 'ready' })
  })
})

describe('resolveLocale', () => {
  it('prefers the explicit request', () => {
    expect(resolveLocale({ requested: 'de', assetDefault: 'fr', allowed: ['en', 'de', 'fr'] })).toBe('de')
  })

  it('falls back to the asset default, then the caller, then English', () => {
    expect(resolveLocale({ assetDefault: 'fr', allowed: ['en', 'fr'] })).toBe('fr')
    expect(resolveLocale({ caller: 'es', allowed: ['en', 'es'] })).toBe('es')
    expect(resolveLocale({ allowed: ['en', 'de'] })).toBe('en')
  })

  it('normalizes region tags', () => {
    expect(resolveLocale({ requested: 'de-AT', allowed: ['en', 'de'] })).toBe('de')
  })

  it('never returns a locale outside the allowed list', () => {
    expect(resolveLocale({ requested: 'ja', allowed: ['en', 'de'] })).toBe('en')
    expect(ASSET_WEBUI_LOCALES).toContain('en')
  })
})

describe('createTranslator', () => {
  it('falls back to English for a missing key', () => {
    const t = createTranslator('de', { en: { hello: 'Hello {name}' }, de: {} })
    expect(t('hello', { name: 'Ada' })).toBe('Hello Ada')
  })

  it('uses the locale dictionary when present', () => {
    const t = createTranslator('de', { en: { hello: 'Hello' }, de: { hello: 'Hallo' } })
    expect(t('hello')).toBe('Hallo')
  })
})

describe('createAssetWebUiAuth', () => {
  it('runs the login handler and notifies subscribers', async () => {
    const seen: string[] = []
    const auth = createAssetWebUiAuth({
      handlers: {
        login: async () => ({ mode: 'guest' }),
        verify: async () => ({ mode: 'user', userId: 'u1', isOwner: true }),
        logout: () => ({ mode: 'anonymous' }),
      },
    })
    auth.subscribe((next) => seen.push(next.mode))
    await auth.login({ email: 'a@b.c' })
    expect(auth.state().mode).toBe('guest')
    await auth.verify({ code: '123' })
    expect(auth.state().mode).toBe('user')
    await auth.logout()
    expect(auth.state().mode).toBe('anonymous')
    expect(seen).toEqual(['guest', 'user', 'anonymous'])
  })
})

describe('transports', () => {
  it('normalizes a region sender result', async () => {
    const send = createRegionTransport(async () => ({ responseCode: 200, responseObject: { ok: 1 } }))
    const result = await send('anx.asset.status', {})
    expect(result.ok).toBe(true)
    expect(result.responseObject).toEqual({ ok: 1 })
  })

  it('reports a missing transport', async () => {
    const send = resolveTransport({ mode: 'region' })
    const result = await send('anx.asset.status', {})
    expect(result.ok).toBe(false)
    expect(result.message).toContain('no transport')
  })

  it('classifies metrics/state commands', () => {
    expect(isMetricsStateCommand('anx.asset.metrics.pull')).toBe(true)
    expect(isMetricsStateCommand('anx.asset.status')).toBe(true)
    expect(isMetricsStateCommand('anx.asset.contract.list')).toBe(false)
    expect(isMetricsStateCommand('anx.oem.robot.move')).toBe(false)
  })

  it('routes metrics to the registry/edge and the rest to the region when no node base', async () => {
    const regionCalls: string[] = []
    const fetchCalls: Array<{ url: string; init?: any }> = []
    const fetchImpl = (async (url: string, init?: any) => {
      fetchCalls.push({ url, init })
      return { ok: true, json: async () => ({ responseCode: 200, responseObject: { values: { a: 1 } } }) }
    }) as unknown as typeof fetch
    const transport = createAssetWebUiTransport({
      regionSender: async (command) => {
        regionCalls.push(command)
        return { responseCode: 200, responseObject: {} }
      },
      // No node/edge/registry base: metrics cannot be served, the rest goes to
      // the region.
      token: 'tok',
      assetId: 'a1',
      fetchImpl,
    })
    const metrics = await transport('anx.asset.metrics.realtime', { assetId: 'a1' })
    expect(metrics.ok).toBe(false)
    expect(fetchCalls).toHaveLength(0)
    await transport('anx.asset.contract.list', {})
    expect(regionCalls).toContain('anx.asset.contract.list')
  })

  it('routes all commands to the node when nodeBaseUrl is set', async () => {
    const fetchCalls: string[] = []
    const regionCalls: string[] = []
    const fetchImpl = (async (url: string) => {
      fetchCalls.push(url)
      return { ok: true, json: async () => ({ responseCode: 200, responseObject: {} }) }
    }) as unknown as typeof fetch
    const transport = createAssetWebUiTransport({
      regionSender: async (command) => {
        regionCalls.push(command)
        return { responseCode: 200, responseObject: {} }
      },
      nodeBaseUrl: 'https://edge.test',
      token: 'tok',
      assetId: 'a1',
      fetchImpl,
    })
    await transport('anx.asset.contract.list', {})
    expect(fetchCalls[0]).toBe('https://edge.test/command/anx.asset.contract.list')
    expect(regionCalls).toEqual([])
  })

  it('wraps anx.oem.* commands in the edge-command proxy', async () => {
    const calls: Array<{ command: string; payload?: Record<string, unknown> }> = []
    const send = createRegionTransport(
      async (command, payload) => {
        calls.push({ command, payload })
        return { responseCode: 200, responseObject: { ok: 1 } }
      },
      { assetId: 'a1' },
    )
    const result = await send('anx.oem.robot.move', { x: 1 })
    expect(calls[0].command).toBe('anx.asset.instance.edge-command')
    expect(calls[0].payload).toEqual({
      assetInstanceId: 'a1',
      command: 'anx.oem.robot.move',
      payload: { x: 1 },
      forceLive: true,
    })
    expect(result.ok).toBe(true)
  })
})

describe('metric snapshot helpers', () => {
  const snapshot = {
    'energy.meter.power_w{meter_id="comp-orno-1",phase="l1"}': 100,
    'energy.meter.power_w{meter_id="comp-orno-1",phase="l2"}': 50,
    'energy.meter.power_w{meter_id="comp-meter-1",phase="l1"}': 7,
    'energy.pv.array.power_w{component="comp-inverter-1"}': 1200,
  }

  it('parses ids and labels', () => {
    expect(parseMetricKey('energy.meter.power_w{meter_id="comp-orno-1",phase="l1"}')).toEqual({
      id: 'energy.meter.power_w',
      labels: { meter_id: 'comp-orno-1', phase: 'l1' },
    })
    expect(parseMetricKey('plain.id')).toEqual({ id: 'plain.id', labels: {} })
  })

  it('normalizes a realtime envelope', () => {
    const out = normalizeLatest({ responseObject: { values: { a: 1, b: '2', c: null } } })
    expect(out).toEqual({ a: 1, b: 2 })
  })

  it('filters series and sums matching meters', () => {
    expect(seriesFor(snapshot, 'energy.meter.power_w')).toHaveLength(3)
    expect(sumMeters(snapshot, 'energy.meter.power_w', ['orno'])).toBe(150)
    expect(valueForMeterPhase(snapshot, 'energy.meter.power_w', 'comp-orno-1', 'l2')).toBe(50)
  })

  it('prefers the meter total row over a phase row', () => {
    const totals = {
      'energy.meter.energy_import_kwh{meter_id="comp-meter-2",phase="l1"}': 0,
      'energy.meter.energy_import_kwh{meter_id="comp-meter-2",raw_id="energy.totalImported"}': 7579.9,
    }
    expect(valueForMeterTotal(totals, 'energy.meter.energy_import_kwh', 'comp-meter-2')).toBe(7579.9)
  })

  it('infers units from metric ids', () => {
    expect(unitForMetric('energy.pv.array.energy_today_kwh')).toBe('kWh')
    expect(unitForMetric('energy.pv.array.power_w')).toBe('W')
    expect(unitForMetric('energy.meter.voltage_v')).toBe('V')
    expect(unitForMetric('mystery')).toBe('')
  })
})

describe('topology helpers', () => {
  it('keeps the wire visible at zero power', () => {
    expect(flowStyle(0, '#f5a623')).toContain('stroke: #f5a623')
    expect(flowStyle(0, '#f5a623')).toContain('opacity: 0.35')
  })

  it('maps a metric to a single or rainbow color', () => {
    expect(flowColor(1200, { mode: 'single', color: '#f5a623' })).toBe('#f5a623')
    expect(flowColor(0, { mode: 'rainbow', min: 0, max: 100 })).toContain('hsl(210')
    expect(flowColor(100, { mode: 'rainbow', min: 0, max: 100 })).toContain('hsl(0')
    expect(flowColor(null, { mode: 'rainbow', color: '#abc' })).toBe('#abc')
  })

  it('renders an arrow wire and a stale wire without power', () => {
    const active = flowWire({ d: 'M0 0 L10 0', speedValue: 1200, color: '#f5a623' })
    expect(active).toContain('marker-end="url(#anx-arrow)"')
    expect(active).toContain('--flow:')
    const reverse = flowWire({ d: 'M0 0 L10 0', speedValue: 1200, color: '#f5a623', reverse: true })
    expect(reverse).toContain('marker-start="url(#anx-arrow)"')
    expect(reverse).not.toContain('marker-end')
    const stale = flowWire({ d: 'M0 0 L10 0', speedValue: 0, color: '#f5a623' })
    expect(stale).toContain('class="wire stale"')
    expect(stale).not.toContain('marker-end')
    expect(stale).not.toContain('marker-start')
    expect(stale).toContain('var(--muted)')
    expect(flowArrowDef()).toContain('context-stroke')
  })

  it('infers protective element state', () => {
    expect(seriesElementState(230, 230).state).toBe('ok')
    expect(seriesElementState(230, 0).state).toBe('open')
    expect(seriesElementState(0, 0).state).toBe('no_supply')
    expect(seriesElementState(null, 230).state).toBe('unknown')
  })

  it('escapes node text', () => {
    expect(svgBox(0, 0, 10, 10, '<x>', ['a & b'])).toContain('&lt;x&gt;')
    expect(svgBox(0, 0, 10, 10, '<x>', ['a & b'])).toContain('a &amp; b')
  })
})

describe('batteryBankSummary', () => {
  const ids = {
    soc: ['energy.battery.bank.soc_pct'],
    voltage: ['energy.battery.bank.voltage_v'],
    current: ['energy.battery.bank.current_a'],
    capacityWh: ['energy.battery.bank.capacity_wh'],
    capacityAh: ['energy.battery.bank.capacity_ah'],
  }

  it('reads the edge-computed bank metrics (no client-side topology math)', () => {
    const snapshot = {
      'energy.battery.bank.soc_pct{source="derived"}': 64,
      'energy.battery.bank.voltage_v{source="derived"}': 53.4,
      'energy.battery.bank.current_a{source="derived"}': 10.4,
      'energy.battery.bank.capacity_wh{source="derived"}': 12288,
      'energy.battery.bank.capacity_ah{source="derived"}': 240,
    }
    const summary = batteryBankSummary(snapshot, ids)
    expect(summary.soc).toBe(64)
    expect(summary.voltage).toBe(53.4)
    expect(summary.current).toBe(10.4)
    expect(summary.power).toBeCloseTo(53.4 * 10.4)
    expect(summary.capacity).toBe(12288)
    expect(summary.capacityAh).toBe(240)
    expect(summary.source).toBe('bank')
  })

  it('reports no bank when the metrics are absent', () => {
    const summary = batteryBankSummary({}, ids)
    expect(summary.source).toBe('none')
    expect(summary.soc).toBeNull()
  })
})

describe('energy stats', () => {
  it('builds an honest daily series and prognosis placeholders', () => {
    const daily = buildDailySeries({ today: 5, yesterday: 4 }, 7)
    expect(daily).toHaveLength(7)
    expect(daily[0]).toEqual({ key: 'today', value: 5, kind: 'actual' })
    expect(daily[1]).toEqual({ key: 'yesterday', value: 4, kind: 'actual' })
    expect(daily[2]).toEqual({ key: 'd2', value: null, kind: 'unknown' })
    expect(buildPrognosis(5)).toHaveLength(5)
    expect(buildPrognosis(5)[0].kind).toBe('prognosis')
  })

  it('uses real per-day history for the older days', () => {
    // oldest → newest: d6..today
    const history = [1, 2, 3, 4, 5, 6, 7]
    const daily = buildDailySeries({ today: 9, yesterday: 8 }, 7, history)
    expect(daily[0]).toEqual({ key: 'today', value: 9, kind: 'actual' })
    expect(daily[1]).toEqual({ key: 'yesterday', value: 8, kind: 'actual' })
    expect(daily[2]).toEqual({ key: 'd2', value: 5, kind: 'actual' })
    expect(daily[6]).toEqual({ key: 'd6', value: 1, kind: 'actual' })
  })

  it('computes the supply mix shares', () => {
    const mix = supplyMix([30, 10, null], 60)
    expect(mix.total).toBe(100)
    expect(mix.entries.find((e) => e.key === 'input1')?.share).toBeCloseTo(0.3)
    expect(mix.pvShare).toBeCloseTo(0.6)
  })

  it('estimates the month from the week-to-date rate', () => {
    const now = new Date(Date.UTC(2026, 11, 10)) // 2026-12-10, Thursday
    const month = estimateMonth(70, now)
    expect(month.daysElapsed).toBe(10)
    expect(month.daysInMonth).toBe(31)
    // 70 kWh over 4 ISO-week days = 17.5/day × 31 = 542.5
    expect(month.estimate).toBeCloseTo(542.5)
  })

  it('builds the full stats view model', () => {
    const stats = buildEnergyStats({
      pv: { today: 2, yesterday: 3, week: 20, lastWeek: 10, total: 886 },
      grid: { today: 5, yesterday: 4, week: 30, lastWeek: 40, total: 8000 },
      soldKwh: 7579,
      gridInputsToday: [5, 0, null],
      now: new Date(Date.UTC(2026, 11, 10)),
    })
    expect(stats.weekTotal).toBe(50)
    expect(stats.lastWeekTotal).toBe(50)
    expect(stats.weekChangePct).toBe(0)
    expect(stats.soldKwh).toBe(7579)
    expect(stats.mix.total).toBe(7)
    expect(stats.year.lifetime).toBe(886)
    expect(stats.pvDaily[0]).toEqual({ key: 'today', value: 2, kind: 'actual' })
    expect(stats.gridDaily[0]).toEqual({ key: 'today', value: 5, kind: 'actual' })
  })
})

describe('interfaces', () => {
  it('normalizes diagnosis responses', () => {
    const health = interfaceHealth({
      peripherals: {
        kinds: [
          { kind: 'modbus', driver: 'scheduler', available: true, enabled: true, channels: ['bus-a'] },
          { kind: 'i2c', driver: 'linux_i2c', available: true, enabled: true, channels: ['/dev/i2c-1'] },
        ],
      },
      connectors: {
        modbus: {
          ports: [
            {
              path: '/dev/ttyUSB0',
              open: true,
              devices: [
                { id: 'comp-meter-1', status: 'online', failures: 0, lastSuccess: '2026-01-01T00:00:00Z' },
                { id: 'comp-meter-3', status: 'offline', failures: 12, lastSuccess: null },
              ],
            },
          ],
        },
      },
      interfaces: { interfaces: { wifi: { available: true }, ethernet: { available: true } } },
      connectivity: {
        snapshot: {
          activeRoute: 'ethernet',
          state: 'online',
          routes: [{ iface: 'eno1', kind: 'ethernet', online: true, rttMs: 3 }],
        },
      },
    })
    expect(health.peripherals.map((p) => p.kind)).toEqual(['modbus', 'i2c'])
    expect(health.modbusPorts[0].open).toBe(true)
    expect(health.modbusPorts[0].devices[1].status).toBe('offline')
    expect(health.activeRoute).toBe('ethernet')
    expect(health.routes[0].rttMs).toBe(3)
    expect(health.wifiAvailable).toBe(true)
  })

  it('prefers contract candidates and falls back to os-known', () => {
    const candidates = networkCandidates({
      wifiList: { owned: [{ ssid: 'ContractNet', accessId: 'acc-1', profileId: 'p-1', ok: true }] },
      connectivity: { candidates: [{ ssid: 'ContractNet', source: 'os_known' }, { ssid: 'Other', source: 'os_known' }] },
    })
    expect(candidates.map((c) => c.ssid)).toEqual(['ContractNet', 'Other'])
    expect(candidates[0].source).toBe('contract')
    expect(activateNetworkPayload(candidates[0])).toEqual({ accessId: 'acc-1' })
    expect(activateNetworkPayload(candidates[1])).toEqual({})
  })
})

describe('createLivePoller', () => {
  it('never overlaps refreshes and pauses while hidden', async () => {
    let hidden = false
    let calls = 0
    let handler: (() => void) | null = null
    const poller = createLivePoller({
      intervalMs: 10,
      refresh: async () => {
        calls += 1
        await new Promise((r) => setTimeout(r, 5))
      },
      isHidden: () => hidden,
      setIntervalFn: (fn) => {
        handler = fn
        return 1
      },
      clearIntervalFn: () => {},
    })
    poller.start()
    expect(handler).toBeTypeOf('function')
    handler!()
    handler!()
    await new Promise((r) => setTimeout(r, 20))
    expect(calls).toBe(1)
    hidden = true
    handler!()
    await new Promise((r) => setTimeout(r, 10))
    expect(calls).toBe(1)
    poller.stop()
  })
})
