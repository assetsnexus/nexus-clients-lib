/**
 * System DIN bodies. One mesh per frame. Ratings point at these ids.
 * Scene units match the visual editor: 1 unit = 100 mm.
 *
 * Two layers live here:
 *  - the legacy single-box bodies (`model-din-*`), still referenced by
 *    `metadata.modelFamilyId` on older products;
 *  - detailed product bodies (`model-mcb-*`, `model-rcd-2m`, `model-meter-*`)
 *    with terminals, a lever/display and text annotations.
 *
 * `resolveProductModel()` picks the body for a marketplace product:
 * OEM `model_3d` document → specific `modelFamilyId` → category default →
 * generic `modelFamilyId`.
 */

// ── detailed product bodies ─────────────────────────────────────────────────

const DIN_H = 90
const DIN_D = 70
const FUSE_BODY = '#e9ecef'
const FUSE_FACE = '#f8f9fa'
const METER_BODY = '#f1f3f5'
const METER_FACE = '#ffffff'
const TERMINAL = '#343a40'
const SCREW = '#adb5bd'
const LEVER = '#212529'
const LCD = '#1b4332'
const LCD_INNER = '#2d6a4f'
const MODBUS = '#2f9e44'
const LABEL = '#ffffff'
const BRAND = '#dee2e6'

/** Box in Y-up millimetres (x = width, y = height, z = depth, front = +z). */
function mmBox(id, name, posMm, sizeMm, color, opacity = 0.94) {
  const w = Number(sizeMm.w) || 1
  const h = Number(sizeMm.h) || 1
  const d = Number(sizeMm.d) || 1
  return {
    id,
    type: 'box',
    name,
    position: { x: (posMm.x || 0) / 100, y: (posMm.y || 0) / 100, z: (posMm.z || 0) / 100 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensionsMm: { widthMm: w, heightMm: h, depthMm: d },
    scale: { x: w / 100, y: h / 100, z: d / 100 },
    color,
    opacity,
    colorMetricKey: null,
    colorMetricConfig: null,
    linkedInterfaceIds: [],
  }
}

function mmSphere(id, name, posMm, diameterMm, color) {
  const d = Number(diameterMm) || 1
  return {
    id,
    type: 'sphere',
    name,
    position: { x: (posMm.x || 0) / 100, y: (posMm.y || 0) / 100, z: (posMm.z || 0) / 100 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensionsMm: { diameterMm: d },
    scale: { x: d / 100, y: d / 100, z: d / 100 },
    color,
    opacity: 0.95,
    colorMetricKey: null,
    colorMetricConfig: null,
    linkedInterfaceIds: [],
  }
}

function terminal(id, xMm, yMm, widthMm, color = TERMINAL) {
  return mmBox(id, id, { x: xMm, y: yMm, z: 0 }, { w: widthMm, h: 8, d: DIN_D - 12 }, color)
}

function screw(id, xMm, yMm) {
  return mmBox(`${id}-screw`, 'Screw', { x: xMm, y: yMm, z: DIN_D / 2 - 6 }, { w: 5, h: 5, d: 3 }, SCREW)
}

function lever(id, xMm, widthMm = 6) {
  return mmBox(id, 'Lever', { x: xMm, y: 10, z: DIN_D / 2 + 4 }, { w: widthMm, h: 18, d: 8 }, LEVER)
}

function faceplate(widthMm, color = FUSE_FACE) {
  return mmBox('face', 'Faceplate', { x: 0, y: 0, z: DIN_D / 2 + 0.5 }, { w: widthMm - 2, h: DIN_H - 8, d: 1 }, color)
}

function labelPlate(widthMm) {
  return mmBox('label', 'Label', { x: 0, y: -20, z: DIN_D / 2 + 1.2 }, { w: widthMm - 4, h: 10, d: 0.6 }, LABEL)
}

function brandStrip(widthMm) {
  return mmBox('brand', 'Brand', { x: 0, y: 28, z: DIN_D / 2 + 1.2 }, { w: widthMm - 4, h: 6, d: 0.6 }, BRAND)
}

function display(widthMm, heightMm, yMm) {
  return [
    mmBox('display', 'Display', { x: 0, y: yMm, z: DIN_D / 2 + 1.2 }, { w: widthMm, h: heightMm, d: 1 }, LCD),
    mmBox('display-inner', 'LCD', { x: 0, y: yMm, z: DIN_D / 2 + 1.8 }, { w: widthMm - 2, h: heightMm - 4, d: 0.6 }, LCD_INNER),
  ]
}

function modbusTerminal(yMm) {
  return mmBox('modbus', 'Modbus A/B', { x: 0, y: yMm, z: DIN_D / 2 + 2 }, { w: 10, h: 6, d: 8 }, MODBUS)
}

function led(xMm, yMm) {
  return mmSphere('led', 'LED', { x: xMm, y: yMm, z: DIN_D / 2 + 1.6 }, 3, MODBUS)
}

function ratingText(position, template, fallback, fontSizeMm = 7) {
  return {
    id: 'rating',
    position,
    source: { kind: 'template', template },
    fallback,
    fontSizeMm,
    color: '#111111',
    background: '#ffffff',
  }
}

function meterText(position, fontSizeMm) {
  return [
    {
      id: 'max-current',
      position,
      source: { kind: 'productField', field: 'electricity.maxCurrentA', suffix: ' A' },
      fallback: '100 A',
      fontSizeMm,
      color: '#111111',
      background: '#ffffff',
    },
    {
      id: 'total-kwh',
      position: { x: position.x, y: position.y - fontSizeMm * 2.4, z: position.z },
      source: { kind: 'metric', metricId: 'energy.meter.energy_import_kwh', decimals: 1, suffix: ' kWh' },
      optional: true,
      fontSizeMm,
      color: '#111111',
      background: '#ffffff',
    },
  ]
}

function dinModel({ id, name, summary, widthMm, shapes, textAnnotations, markers }) {
  return {
    id,
    name,
    summary,
    visibility: 'system',
    widthMm,
    visualModel: {
      schemaVersion: 3,
      viewMode: '3d',
      shapes,
      interfaceMarkers: markers || [],
      textAnnotations: textAnnotations || [],
    },
  }
}

function poleXs(poles) {
  if (poles <= 1) return [0]
  const step = 18
  const start = -((poles - 1) * step) / 2
  return Array.from({ length: poles }, (_, i) => start + i * step)
}

function mcbModel(poles) {
  const widthMm = poles * 18
  const xs = poleXs(poles)
  const one = poles === 1
  const shapes = [
    mmBox('body', 'Body', { x: 0, y: 0, z: 0 }, { w: widthMm, h: DIN_H, d: DIN_D }, FUSE_BODY),
    faceplate(widthMm),
    ...xs.flatMap((x, i) => {
      const suffix = one ? '' : `-l${i + 1}`
      return [
        terminal(`in${suffix}`, x, 41, 14),
        terminal(`out${suffix}`, x, -41, 14),
        screw(`in${suffix}`, x, 41),
        screw(`out${suffix}`, x, -41),
      ]
    }),
    ...xs.map((x, i) => lever(one ? 'lever' : `lever-l${i + 1}`, x)),
    labelPlate(widthMm),
    brandStrip(widthMm),
  ]
  const markers = xs.flatMap((x, i) => {
    const suffix = one ? '' : `-l${i + 1}`
    const label = one ? 'L' : `L${i + 1}`
    return [
      { interfaceId: `in${suffix}`, shapeId: `in${suffix}`, position: { x: x / 100, y: 0.41, z: 0.35 }, label: `${label} in` },
      { interfaceId: `out${suffix}`, shapeId: `out${suffix}`, position: { x: x / 100, y: -0.41, z: 0.35 }, label: `${label} out` },
    ]
  })
  return dinModel({
    id: `model-mcb-${poles}p`,
    name: `Rail fuse ${poles}P`,
    summary: `${poles}-pole miniature circuit breaker, ${widthMm} mm`,
    widthMm,
    shapes,
    textAnnotations: [
      ratingText({ x: 0, y: -20, z: 37 }, '{electricity.tripCurve}{electricity.ratedCurrentA}', 'C16'),
    ],
    markers,
  })
}

function rcdModel(poles) {
  const widthMm = poles * 18
  const xs = poleXs(poles)
  const shapes = [
    mmBox('body', 'Body', { x: 0, y: 0, z: 0 }, { w: widthMm, h: DIN_H, d: DIN_D }, FUSE_BODY),
    faceplate(widthMm),
    ...xs.flatMap((x, i) => [
      terminal(`in-${i + 1}`, x, 41, 12),
      terminal(`out-${i + 1}`, x, -41, 12),
      screw(`in-${i + 1}`, x, 41),
      screw(`out-${i + 1}`, x, -41),
    ]),
    lever('lever', 0, Math.min(14, widthMm - 8)),
    mmBox('test-button', 'Test', { x: widthMm / 2 - 8, y: -20, z: DIN_D / 2 + 2 }, { w: 6, h: 6, d: 4 }, '#e03131'),
    labelPlate(widthMm),
    brandStrip(widthMm),
  ]
  const markers = xs.flatMap((x, i) => [
    { interfaceId: `in-${i + 1}`, shapeId: `in-${i + 1}`, position: { x: x / 100, y: 0.41, z: 0.35 }, label: `P${i + 1} in` },
    { interfaceId: `out-${i + 1}`, shapeId: `out-${i + 1}`, position: { x: x / 100, y: -0.41, z: 0.35 }, label: `P${i + 1} out` },
  ])
  return dinModel({
    id: `model-rcd-${poles}m`,
    name: `RCD ${poles}P`,
    summary: `${poles}-pole residual-current device, ${widthMm} mm, test button`,
    widthMm,
    shapes,
    textAnnotations: [
      ratingText(
        { x: 0, y: -20, z: 37 },
        '{electricity.ratedCurrentA}A {electricity.residualCurrentMa}mA',
        '40A 30mA',
        6,
      ),
    ],
    markers,
  })
}

const DETAILED_MODELS = Object.freeze([
  mcbModel(1),
  mcbModel(2),
  mcbModel(3),
  mcbModel(4),
  rcdModel(2),
  rcdModel(4),
  dinModel({
    id: 'model-meter-1p',
    name: 'Smart meter 1P',
    summary: '1-phase DIN energy meter, 18 mm, Modbus A/B above the display',
    widthMm: 18,
    shapes: [
      mmBox('body', 'Body', { x: 0, y: 0, z: 0 }, { w: 18, h: DIN_H, d: DIN_D }, METER_BODY),
      faceplate(18, METER_FACE),
      ...display(12, 26, 8),
      terminal('in', 0, 41, 14),
      terminal('out', 0, -41, 14),
      screw('in', 0, 41),
      screw('out', 0, -41),
      modbusTerminal(30),
      labelPlate(18),
      brandStrip(18),
      led(6, -30),
    ],
    textAnnotations: meterText({ x: 0, y: 14, z: 37 }, 4.5),
    markers: [
      { interfaceId: 'in', shapeId: 'in', position: { x: 0, y: 0.41, z: 0.35 }, label: 'L in' },
      { interfaceId: 'out', shapeId: 'out', position: { x: 0, y: -0.41, z: 0.35 }, label: 'L out' },
      { interfaceId: 'modbus', shapeId: 'modbus', position: { x: 0, y: 0.3, z: 0.37 }, label: 'Modbus A/B' },
    ],
  }),
  dinModel({
    id: 'model-meter-3p',
    name: 'Smart meter 3P',
    summary: '3-phase DIN energy meter, 72 mm, L1/L2/L3/N top and bottom, Modbus at the bottom',
    widthMm: 72,
    shapes: [
      mmBox('body', 'Body', { x: 0, y: 0, z: 0 }, { w: 72, h: DIN_H, d: DIN_D }, METER_BODY),
      faceplate(72, METER_FACE),
      ...display(40, 30, 8),
      terminal('in-l1', -27, 41, 14),
      terminal('in-l2', -9, 41, 14),
      terminal('in-l3', 9, 41, 14),
      terminal('in-n', 27, 41, 14),
      terminal('out-l1', -27, -41, 14),
      terminal('out-l2', -9, -41, 14),
      terminal('out-l3', 9, -41, 14),
      terminal('out-n', 27, -41, 14),
      screw('in-l1', -27, 41),
      screw('in-l2', -9, 41),
      screw('in-l3', 9, 41),
      screw('in-n', 27, 41),
      screw('out-l1', -27, -41),
      screw('out-l2', -9, -41),
      screw('out-l3', 9, -41),
      screw('out-n', 27, -41),
      modbusTerminal(-30),
      labelPlate(72),
      brandStrip(72),
      led(30, -30),
    ],
    textAnnotations: meterText({ x: 0, y: 14, z: 37 }, 5),
    markers: [
      { interfaceId: 'in-l1', shapeId: 'in-l1', position: { x: -0.27, y: 0.41, z: 0.35 }, label: 'L1 in' },
      { interfaceId: 'in-l2', shapeId: 'in-l2', position: { x: -0.09, y: 0.41, z: 0.35 }, label: 'L2 in' },
      { interfaceId: 'in-l3', shapeId: 'in-l3', position: { x: 0.09, y: 0.41, z: 0.35 }, label: 'L3 in' },
      { interfaceId: 'in-n', shapeId: 'in-n', position: { x: 0.27, y: 0.41, z: 0.35 }, label: 'N in' },
      { interfaceId: 'out-l1', shapeId: 'out-l1', position: { x: -0.27, y: -0.41, z: 0.35 }, label: 'L1 out' },
      { interfaceId: 'out-l2', shapeId: 'out-l2', position: { x: -0.09, y: -0.41, z: 0.35 }, label: 'L2 out' },
      { interfaceId: 'out-l3', shapeId: 'out-l3', position: { x: 0.09, y: -0.41, z: 0.35 }, label: 'L3 out' },
      { interfaceId: 'out-n', shapeId: 'out-n', position: { x: 0.27, y: -0.41, z: 0.35 }, label: 'N out' },
      { interfaceId: 'modbus', shapeId: 'modbus', position: { x: 0, y: -0.3, z: 0.37 }, label: 'Modbus A/B' },
    ],
  }),
])

// ── legacy single-box bodies ────────────────────────────────────────────────

export const SYSTEM_DIN_MODELS = Object.freeze([
  body('model-din-mcb-1m', 'DIN MCB 1-wire', 18, '#f8f9fa', '1 module, one clamp'),
  body('model-din-mcb-1m-2w', 'DIN MCB 2-wire slim', 18, '#f1f3f5', 'same width as 1-wire, smaller terminals'),
  body('model-din-mcb-2m', 'DIN MCB 2-module', 36, '#f8f9fa', 'B10–C64 share this body'),
  body('model-din-rcd-2m', 'DIN RCD', 36, '#ffd43b', '2 modules'),
  body('model-din-tongou-2m', 'Tongou smart fuse', 36, '#4dabf7', 'WiFi fuse and meter'),
  body('model-din-sdm630', 'SDM630', 72, '#e9ecef', '4 modules'),
  body('model-din-orno', 'ORNO 1P meter', 36, '#dee2e6', '1-phase meter'),
  body('model-din-ats', 'Transfer switch', 36, '#748ffc', 'input I / input II'),
  body('model-din-relay', 'DIN relay', 36, '#ff922b', '0/1 contactor'),
  body('model-din-schuko', 'DIN Schuko', 36, '#fff3bf', 'rail socket'),
  body('model-din-terminal', 'Screw terminal', 36, '#adb5bd', 'grid incomer'),
  body('model-cee-32a', 'CEE 32 A', 90, '#4dabf7', 'enclosure socket', 80),
  body('model-pi-5', 'Raspberry Pi 5', 54, '#2f9e44', 'board'),
  body('model-usb-rs485', 'USB-RS485', 18, '#212529', 'Modbus dongle'),
  ...DETAILED_MODELS,
])

function body(id, name, widthMm, color, summary, depthMm = 70) {
  const heightMm = id === 'model-cee-32a' ? 90 : 90
  const shape = {
    id: `${id}-shape`,
    type: 'box',
    name,
    position: { x: widthMm / 200, y: heightMm / 200, z: depthMm / 200 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensionsMm: { widthMm, heightMm, depthMm },
    scale: { x: widthMm / 100, y: heightMm / 100, z: depthMm / 100 },
    color,
    opacity: 0.94,
    colorMetricKey: null,
    colorMetricConfig: null,
    sourceModelId: id,
    linkedInterfaceIds: [`if-${id}`],
  }
  return {
    id,
    name,
    summary,
    visibility: 'system',
    visualModel: {
      viewMode: '3d',
      shapes: [shape],
      interfaceMarkers: [
        {
          interfaceId: `if-${id}`,
          shapeId: shape.id,
          position: { x: 0, y: heightMm / 200, z: depthMm / 200 },
          label: 'terminals',
        },
      ],
    },
  }
}

/** Detailed bodies that should win over a generic `modelFamilyId`. */
export const DETAILED_MODEL_IDS = Object.freeze(new Set(DETAILED_MODELS.map((m) => m.id)))

/** Legacy single-box family ids the category default is allowed to replace. */
const GENERIC_FAMILY_IDS = new Set([
  'model-din-mcb-1m',
  'model-din-mcb-1m-2w',
  'model-din-mcb-2m',
  'model-din-rcd-2m',
  'model-din-sdm630',
  'model-din-orno',
])

// ── catalog lookup ──────────────────────────────────────────────────────────

export function findSystemModel(id, library) {
  if (!id) return null
  if (library && library[id]) return library[id]
  return SYSTEM_DIN_MODELS.find((model) => model.id === id) || null
}

export function searchSystemModels(query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return SYSTEM_DIN_MODELS.slice()
  return SYSTEM_DIN_MODELS.filter((model) => {
    const hay = `${model.name} ${model.id} ${model.summary}`.toLowerCase()
    return hay.includes(q)
  })
}

/** Deep-copy a library model into a blueprint visual model. Not a live reference. */
export function cloneLibraryModel(visualModel, libraryModel, offsetIndex = 0) {
  const base = visualModel && typeof visualModel === 'object' ? visualModel : { shapes: [], interfaceMarkers: [] }
  const src = libraryModel && libraryModel.visualModel ? libraryModel.visualModel : libraryModel
  const stamp = Date.now()
  const dx = offsetIndex * 1.2
  const idMap = {}
  const shapes = (src.shapes || []).map((shape, index) => {
    const id = `clone_${libraryModel.id || 'model'}_${stamp}_${index}`
    idMap[shape.id] = id
    return {
      ...shape,
      id,
      sourceModelId: libraryModel.id || shape.sourceModelId || null,
      position: {
        x: (shape.position && shape.position.x ? shape.position.x : 0) + dx,
        y: (shape.position && shape.position.y) || 0,
        z: (shape.position && shape.position.z) || 0,
      },
      dimensionsMm: { ...(shape.dimensionsMm || {}) },
      linkedInterfaceIds: (shape.linkedInterfaceIds || []).slice(),
    }
  })
  const markers = (src.interfaceMarkers || []).map((marker) => ({
    ...marker,
    shapeId: idMap[marker.shapeId] || marker.shapeId,
    position: { ...(marker.position || { x: 0, y: 0, z: 0 }) },
  }))
  const textAnnotations = (src.textAnnotations || []).map((annotation) => ({
    ...annotation,
    position: { ...(annotation.position || { x: 0, y: 0, z: 0 }) },
    source: annotation.source ? { ...annotation.source } : undefined,
  }))
  return {
    ...base,
    shapes: [...(base.shapes || []), ...shapes],
    interfaceMarkers: [...(base.interfaceMarkers || []), ...markers],
    ...(textAnnotations.length ? { textAnnotations: [...(base.textAnnotations || []), ...textAnnotations] } : {}),
  }
}

// ── product → model resolution ──────────────────────────────────────────────

function cloneVisualModel(model) {
  if (!model) return null
  return JSON.parse(JSON.stringify(model))
}

function productHaystack(product) {
  return `${product && (product.name || '')} ${product && (product._id || '')} ${product && (product.id || '')}`.toLowerCase()
}

function productCategories(product) {
  return (Array.isArray(product && product.categories) ? product.categories : [])
    .map((c) => String(c || '').toLowerCase())
}

function parsePoles(value) {
  if (value == null) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const m = String(value).match(/(\d+)/)
  return m ? Number(m[1]) : 0
}

/** Read a field by flat dotted key, falling back to a nested object path. */
function readField(fields, key) {
  if (!fields || !key) return undefined
  if (fields[key] != null) return fields[key]
  let cur = fields
  for (const part of String(key).split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[part]
  }
  return cur
}

function poleCount(product, opts = {}) {
  const fv = (product && product.fieldValues) || {}
  const meta = (product && product.metadata) || {}
  const poles = parsePoles(readField(fv, 'electricity.poles')) || parsePoles(meta.poles)
  const moduleWidth = Number(readField(fv, 'din.moduleWidth') || 0)
  const widthMm = Number(opts.widthMm || meta.moduleWidthMm || 0)
  const fromWidth = widthMm > 0 ? Math.round(widthMm / 18) : 0
  return Math.max(1, Math.min(4, poles || Math.round(moduleWidth) || fromWidth || 1))
}

function isThreePhase(product, opts = {}) {
  const fv = (product && product.fieldValues) || {}
  const meta = (product && product.metadata) || {}
  const phases = parsePoles(readField(fv, 'electricity.phases')) || parsePoles(meta.phases)
  const widthMm = Number(opts.widthMm || meta.moduleWidthMm || 0)
  return poleCount(product, opts) >= 3 || phases >= 3 || widthMm >= 54
}

/** Category-level default body id for a product (1-phase vs 3-phase aware). */
export function categoryModelId(product, opts = {}) {
  if (!product) return null
  const cats = productCategories(product)
  const hay = productHaystack(product)
  const poles = poleCount(product, opts)
  const isCee = cats.some((c) => c === 'cee') || /\bcee\b/.test(hay)
  if (isCee) {
    const color = /red/.test(hay) ? 'red' : 'blue'
    const amps = /63/.test(hay) ? 63 : /16/.test(hay) ? 16 : 32
    const side = /\bfemale\b|\boutlet\b/.test(hay) ? 'female' : 'male'
    return `model-cee-${color}-${amps}a-${side}`
  }
  const isSchuko = cats.some((c) => c === 'schuko') || /\bschuko\b/.test(hay)
  if (isSchuko) {
    const side = /\bfemale\b|\boutlet\b/.test(hay) ? 'female' : 'male'
    return `model-schuko-${side}`
  }
  const isMc4 = /\bmc4\b/.test(hay) || (cats.some((c) => c === 'connector') && cats.some((c) => c === 'pv'))
  if (isMc4) {
    const side = /\bfemale\b/.test(hay) ? 'female' : 'male'
    return `model-mc4-${side}`
  }
  const isRcd = cats.some((c) => c === 'rcd' || c === 'rcbo' || c === 'rccb') || /\brcd\b|\brcbo\b|\brccb\b/.test(hay)
  if (isRcd) return poles >= 4 ? 'model-rcd-4m' : 'model-rcd-2m'
  const isMcb = cats.some((c) => c === 'mcb' || c === 'miniature-circuit-breaker') || /\bmcb\b|circuit breaker/.test(hay)
  if (isMcb) return `model-mcb-${poles}p`
  const isMeter = cats.some((c) => c === 'smart-meter' || c === 'energy-meter') || /energy meter|smart meter/.test(hay)
  if (isMeter) return isThreePhase(product, opts) ? 'model-meter-3p' : 'model-meter-1p'
  return null
}

/**
 * Resolve the detailed visual model for a marketplace product.
 * @param {object} product
 * @param {{ widthMm?: number }} [opts] placed shape width, used for 1P/3P
 * @returns {object|null} visual model (deep copy)
 */
export function resolveProductModel(product, opts = {}) {
  if (!product) return null
  const library = opts.modelLibrary || null
  const docs = Array.isArray(product.documents) ? product.documents : []
  const doc =
    docs.find((d) => d && d.type === 'model_3d' && (d.format === 'anx_composition' || !d.format) && d.isPrimary) ||
    docs.find((d) => d && d.type === 'model_3d' && (d.format === 'anx_composition' || !d.format))
  const docModel = doc && doc.metadata && doc.metadata.visualModel
  if (docModel && Array.isArray(docModel.shapes) && docModel.shapes.length) {
    return cloneVisualModel(docModel)
  }

  const familyId = product.metadata && product.metadata.modelFamilyId
  if (familyId && !GENERIC_FAMILY_IDS.has(familyId)) {
    const found = findSystemModel(familyId, library)
    if (found) return cloneVisualModel(found.visualModel)
  }

  const categoryId = categoryModelId(product, opts)
  if (categoryId) {
    const found = findSystemModel(categoryId, library)
    if (found) return cloneVisualModel(found.visualModel)
  }

  if (familyId) {
    const found = findSystemModel(familyId, library)
    if (found) return cloneVisualModel(found.visualModel)
  }
  return null
}

// ── text annotations ────────────────────────────────────────────────────────

function metricNumber(metrics, key) {
  if (!metrics || !key) return null
  const raw = metrics[key]
  if (raw == null) return null
  if (typeof raw === 'number') return raw
  if (typeof raw === 'object') {
    if ('value' in raw) return metricNumber({ v: raw.value }, 'v')
    if ('v' in raw && typeof raw.v === 'number') return raw.v
  }
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

/**
 * Resolve one text annotation to a string, or null when it should not render.
 * @param {object} annotation
 * @param {{ productFields?: object, metrics?: object }} [ctx]
 * @returns {string|null}
 */
export function resolveTextAnnotation(annotation, ctx = {}) {
  if (!annotation) return null
  const src = annotation.source || {}
  const fields = ctx.productFields || {}
  const metrics = ctx.metrics || {}
  if (src.kind === 'template') {
    const text = String(src.template || '').replace(/\{([^}]+)\}/g, (_, key) => {
      const v = readField(fields, key)
      return v == null ? '' : String(v)
    })
    return text || annotation.fallback || null
  }
  if (src.kind === 'productField') {
    const v = readField(fields, src.field)
    if (v == null || v === '') return annotation.fallback || null
    return `${v}${src.suffix || ''}`
  }
  if (src.kind === 'metric') {
    const v = metricNumber(metrics, src.metricId)
    if (v == null) return annotation.optional ? null : annotation.fallback || null
    const n = Number(v)
    const text = Number.isFinite(n) ? n.toFixed(src.decimals == null ? 1 : src.decimals) : String(v)
    return `${text}${src.suffix || ''}`
  }
  return annotation.text || annotation.fallback || null
}

/** Resolve every annotation on a visual model. */
export function resolveModelTextAnnotations(visualModel, ctx = {}) {
  const annotations = (visualModel && visualModel.textAnnotations) || []
  const out = []
  for (const annotation of annotations) {
    const text = resolveTextAnnotation(annotation, ctx)
    if (!text) continue
    out.push({ ...annotation, text })
  }
  return out
}
