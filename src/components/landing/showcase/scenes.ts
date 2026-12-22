import type { AppModeId } from '@incantly/sdk'

/**
 * Every visual the landing showcase renders using the real `@incantly/sdk` engine:
 * its Solutus mode (`figure`, `graphing`, `graphing3d`), script, and interactive parameter presets.
 */

export type VisualKind = 'compound' | 'kepler' | 'memory' | 'market' | 'wave3d'
export type Readout = { label: string; value: string; accent?: boolean }
export type ReadoutSink = (rows: Readout[]) => void

export type ParamOption = { value: number; label: string; description: string }

export type SceneConfig = {
  label: string
  modeLabel: string
  mode: AppModeId
  axes: boolean
  grid: boolean
  /** Keeps 1:1 X/Y pixel aspect ratio (true for geometry/orbits, false for data charts). */
  keepRatio?: boolean
  script: string
  param?: {
    varName: string
    label: string
    initial: number
    min: number
    max: number
    step: number
    options: ParamOption[]
  }
}

export const sceneConfigs: Record<VisualKind, SceneConfig> = {
  compound: {
    label: 'Interactive finance chart comparing starting to invest today versus waiting 10 years',
    modeLabel: 'Finance Chart',
    mode: 'graphing',
    axes: true,
    grid: true,
    keepRatio: false,
    script: [
      '@clock 1..30',
      '@view -2 32 -2 24',
      '@xaxis unit "yr" "Years"',
      '@yaxis unit "k" "Balance ($k)"',
      'rate = 8 in 4..11',
      'early(x) = (1 + rate / 100)^x with color = #2563eb',
      'late(x) = (1 + rate / 100)^max(x - 10, 0) with color = #94a3b8',
      'gain = Integral(early, 0, t) with color = #3b82f6, opacity = 0.16',
      'P_early = (t, early(t)) with color = #2563eb, label = none',
      'P_late = (t, late(t)) with color = #64748b, label = none',
      'gap = Segment(P_late, P_early) with color = #10b981',
    ].join('\n'),
    param: {
      varName: 'rate',
      label: 'Annual return (%)',
      initial: 8,
      min: 4,
      max: 11,
      step: 1,
      options: [
        { value: 5, label: '5%', description: 'Conservative 5% annual return' },
        { value: 8, label: '8%', description: 'Historical 8% market average' },
        { value: 11, label: '11%', description: 'High-growth 11% return' },
      ],
    },
  },
  kepler: {
    label: 'Interactive orbital physics simulation with Kepler’s second law, velocity and gravity vectors',
    modeLabel: 'Physics Simulation',
    mode: 'figure',
    axes: false,
    grid: false,
    script: [
      '@clock 0..6.283',
      '@view -4.6 3.6 -3.35 3.35',
      'ecc = 0.58 in 0..0.76',
      'a = 2.35',
      'b = a * sqrt(1 - ecc * ecc)',
      'c = a * ecc',
      'E = t + ecc * sin(t) + 0.5 * ecc * ecc * sin(2 * t)',
      'E0 = max(E - 0.54, 0)',
      'sunGlowOuter = Circle((0, 0), 0.56) with color = #fde68a, opacity = 0.35',
      'sunGlowInner = Circle((0, 0), 0.36) with color = #fbbf24, opacity = 0.55',
      'sunCore = Circle((0, 0), 0.2) with color = #f59e0b, opacity = 0.95',
      'S = (0, 0) with visible = false',
      'outerOrbit = Circle((0, 0), 3.1) with color = #cbd5e1, opacity = 0.45',
      'outerTrail = Curve(3.1 * cos(u), 3.1 * sin(u), u, max(t * 0.5 - 0.85, 0), max(t * 0.5, 0.05)) with color = #94a3b8',
      'outerP = (3.1 * cos(t * 0.5), 3.1 * sin(t * 0.5)) with color = #64748b, label = none',
      'orbit = Curve(a * cos(u) - c, b * sin(u), u, 0, 6.283) with color = #93c5fd',
      'px = a * cos(E) - c',
      'py = b * sin(E)',
      'P = (px, py) with color = #2563eb, label = none',
      'planetBody = Circle(P, 0.13) with color = #2563eb, opacity = 0.95',
      'P0 = (a * cos(E0) - c, b * sin(E0)) with visible = false',
      'Pm = (a * cos(0.5 * (E + E0)) - c, b * sin(0.5 * (E + E0))) with visible = false',
      'wedge = Polygon(S, P0, Pm, P) with color = #3b82f6, opacity = 0.22',
      'sweepArc = Curve(a * cos(u) - c, b * sin(u), u, E0, max(E, 0.05)) with color = #2563eb',
      'moonPath = Circle(P, 0.36) with color = #bae6fd, opacity = 0.7',
      'moon = (px + 0.36 * cos(6 * t), py + 0.36 * sin(6 * t)) with color = #38bdf8, label = none',
      'r = max(sqrt(px * px + py * py), 0.35)',
      'vxRaw = -a * sin(E)',
      'vyRaw = b * cos(E)',
      'vNorm = max(sqrt(vxRaw * vxRaw + vyRaw * vyRaw), 0.01)',
      'vux = vxRaw / vNorm',
      'vuy = vyRaw / vNorm',
      'vLen = min(1.55 / sqrt(r), 1.9)',
      'velTip = (px + vux * vLen, py + vuy * vLen) with visible = false',
      'velL = (px + vux * (vLen - 0.22) - vuy * 0.1, py + vuy * (vLen - 0.22) + vux * 0.1) with visible = false',
      'velR = (px + vux * (vLen - 0.22) + vuy * 0.1, py + vuy * (vLen - 0.22) - vux * 0.1) with visible = false',
      'velShaft = Segment(P, velTip) with color = #10b981',
      'velHead = Polygon(velTip, velL, velR) with color = #10b981, opacity = 0.95',
      'gux = -px / r',
      'guy = -py / r',
      'gLen = min(1.35 / (r * r), min(r - 0.3, 1.5))',
      'gravTip = (px + gux * gLen, py + guy * gLen) with visible = false',
      'gravL = (px + gux * (gLen - 0.2) - guy * 0.09, py + guy * (gLen - 0.2) + gux * 0.09) with visible = false',
      'gravR = (px + gux * (gLen - 0.2) + guy * 0.09, py + guy * (gLen - 0.2) - gux * 0.09) with visible = false',
      'gravShaft = Segment(P, gravTip) with color = #ef4444',
      'gravHead = Polygon(gravTip, gravL, gravR) with color = #ef4444, opacity = 0.95',
    ].join('\n'),
    param: {
      varName: 'ecc',
      label: 'Orbit eccentricity (e)',
      initial: 0.58,
      min: 0,
      max: 0.76,
      step: 0.04,
      options: [
        { value: 0, label: 'e = 0 (Circle)', description: 'Circular orbit with constant speed' },
        { value: 0.4, label: 'e = 0.4', description: 'Moderately elliptical orbit' },
        { value: 0.72, label: 'e = 0.72 (Comet)', description: 'Extreme comet-like slingshot' },
      ],
    },
  },
  market: {
    label: 'Interactive economics chart showing supply, shifting demand, equilibrium price, and consumer surplus',
    modeLabel: 'Economics Chart',
    mode: 'graphing',
    axes: true,
    grid: true,
    script: [
      '@clock 0..6.283',
      '@view -1 15 -1 13',
      '@xaxis unit "k" "Quantity"',
      '@yaxis currency USD "Price"',
      'shift = 9.5 in 6.5..12.5',
      'dLive = shift + 1.3 * sin(t)',
      'supply(x) = 1.6 + 0.65 * x with color = #64748b',
      'demand(x) = dLive - 0.7 * x with color = #2563eb',
      'qe = (dLive - 1.6) / 1.35',
      'pe = 1.6 + 0.65 * qe',
      'E = (qe, pe) with color = #10b981, label = none',
      'P_top = (0, dLive) with visible = false',
      'P_eqY = (0, pe) with visible = false',
      'P_eqX = (qe, 0) with visible = false',
      'surplus = Polygon(P_top, P_eqY, E) with color = #3b82f6, opacity = 0.18',
      'priceLine = Segment(P_eqY, E) with color = #10b981',
      'qtyLine = Segment(P_eqX, E) with color = #10b981',
    ].join('\n'),
    param: {
      varName: 'shift',
      label: 'Demand level',
      initial: 9.5,
      min: 6.5,
      max: 12.5,
      step: 0.5,
      options: [
        { value: 7, label: 'Low', description: 'Soft market demand' },
        { value: 9.5, label: 'Balanced', description: 'Baseline equilibrium' },
        { value: 12, label: 'Surge', description: 'High demand shock' },
      ],
    },
  },
  memory: {
    label: 'Interactive psychology chart comparing cramming versus spaced repetition memory retention',
    modeLabel: 'Memory Curve',
    mode: 'graphing',
    axes: true,
    grid: true,
    keepRatio: false,
    script: [
      '@clock 2..90',
      '@view -5 95 -8 108',
      '@xaxis unit "d" "Days"',
      '@yaxis unit "%" "Memory kept"',
      'strength = 55 in 15..95',
      'cram(x) = 100 * exp(-x / 10) with color = #ef4444',
      'spaced(x) = 100 * exp(-x / strength) with color = #2563eb',
      'kept = Integral(spaced, 0, t) with color = #3b82f6, opacity = 0.16',
      'P_cram = (t, cram(t)) with color = #ef4444, label = none',
      'P_spaced = (t, spaced(t)) with color = #2563eb, label = none',
      'diff = Segment(P_cram, P_spaced) with color = #10b981',
    ].join('\n'),
    param: {
      varName: 'strength',
      label: 'Memory stability (days)',
      initial: 55,
      min: 15,
      max: 95,
      step: 5,
      options: [
        { value: 25, label: '1 review', description: 'Single review (25d stability)' },
        { value: 55, label: 'Spaced', description: 'Spaced repetition (55d stability)' },
        { value: 90, label: 'Mastered', description: 'Long-term mastery (90d stability)' },
      ],
    },
  },
  wave3d: {
    label: 'Interactive 3D simulation of two-source wave interference',
    modeLabel: '3D Space',
    mode: 'graphing3d',
    axes: true,
    grid: true,
    script: [
      '@clock 0..6.283',
      'k = 1.8 in 0.8..3.2',
      'd = 1.4 in 0.4..2.8',
      'f(x, y) = 0.58 * (sin(k * sqrt((x - d) * (x - d) + y * y) - t) + sin(k * sqrt((x + d) * (x + d) + y * y) - t)) * exp(-0.045 * (x * x + y * y)) with color = #2563eb',
    ].join('\n'),
    param: {
      varName: 'k',
      label: 'Wave frequency (k)',
      initial: 1.8,
      min: 0.8,
      max: 3.2,
      step: 0.2,
      options: [
        { value: 1.2, label: 'k = 1.2', description: 'Broad gentle ripples' },
        { value: 1.8, label: 'k = 1.8', description: 'Balanced interference' },
        { value: 2.8, label: 'k = 2.8', description: 'Tight high-frequency nodes' },
      ],
    },
  },
}
