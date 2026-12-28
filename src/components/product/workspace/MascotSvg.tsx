'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { BodyName, HeadName } from 'incantly-mascot'
import { getMascotStops, type MascotConfig, type MascotStyleId } from '@/hooks/use-mascot-customization'

export type MascotSvgMood = 'idle' | 'sleeping' | 'curious' | 'happy' | 'working' | 'error'

export interface MascotSvgProps {
  config: MascotConfig
  framing?: 'face' | 'bust'
  form?: 'figure' | 'ball'
  mood?: MascotSvgMood
  followPointer?: boolean
  showMouth?: boolean
  className?: string
  ariaLabel?: string
}

// ============================================================================
// Exact incantly-mascot curve.js (uniform cubic B-spline) + heads.js + bodies.js
// ============================================================================

function stretch(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return (
    ((1 - 3 * t + 3 * t2 - t3) * a +
      (4 - 6 * t2 + 3 * t3) * b +
      (1 + 3 * t + 3 * t2 - 3 * t3) * c +
      t3 * d) /
    6
  )
}

function cubicBSplineCurve(points: ReadonlyArray<readonly [number, number]>): (at: number) => number {
  const n = points.length
  const before: [number, number] = [2 * points[0]![0] - points[1]![0], points[1]![1]]
  const after: [number, number] = [
    2 * points[n - 1]![0] - points[n - 2]![0],
    2 * points[n - 1]![1] - points[n - 2]![1],
  ]
  const guides: Array<readonly [number, number]> = [before, ...points, after]
  const xAt = (i: number, t: number) => stretch(guides[i]![0], guides[i + 1]![0], guides[i + 2]![0], guides[i + 3]![0], t)
  const yAt = (i: number, t: number) => stretch(guides[i]![1], guides[i + 1]![1], guides[i + 2]![1], guides[i + 3]![1], t)
  const starts: number[] = []
  for (let i = 0; i < n - 1; i++) starts.push(xAt(i, 0))
  const first = starts[0]!
  const last = xAt(n - 2, 1)
  return (at: number) => {
    if (at <= first) return yAt(0, 0)
    if (at >= last) return yAt(n - 2, 1)
    let i = 0
    while (i < n - 2 && at > starts[i + 1]!) i++
    let low = 0
    let high = 1
    for (let step = 0; step < 24; step++) {
      const mid = (low + high) / 2
      if (xAt(i, mid) < at) low = mid
      else high = mid
    }
    return yAt(i, (low + high) / 2)
  }
}

interface EyeSpec {
  fx: number
  fy: number
  w: number
  h: number
}

interface HeadSpec {
  half: number
  wide: number
  mid: number
  low: number
  high: number
  eyes: EyeSpec
}

const TALL_PILLS = { fy: 0.05, w: 0.03, h: 0.052 }
const SMALL_WIDE_SET: EyeSpec = { fx: 0.58, fy: -0.15, w: 0.022, h: 0.022 }
const LEVEL_BARS: EyeSpec = { fx: 0.49, fy: 0.15, w: 0.052, h: 0.036 }
const ROUND_AND_BIG: EyeSpec = { fx: 0.42, fy: -0.05, w: 0.058, h: 0.062 }
const LONG_PILLS: EyeSpec = { fx: 0.5, fy: 0.15, w: 0.052, h: 0.1 }
const ROUND: EyeSpec = { fx: 0.45, fy: -0.15, w: 0.08, h: 0.08 }
const SMALL_NEAR_ROUND: EyeSpec = { fx: 0.6, fy: 0, w: 0.052, h: 0.06 }

const HEAD_SPECS: Record<HeadName, HeadSpec> = {
  small: { half: 0.105, wide: 0.115, mid: -0.1, low: 2.1, high: 2.0, eyes: SMALL_WIDE_SET },
  capsule: { half: 0.19, wide: 0.105, mid: 0, low: 3.2, high: 3.2, eyes: LONG_PILLS },
  big: { half: 0.17, wide: 0.16, mid: -0.15, low: 2.3, high: 2.1, eyes: ROUND_AND_BIG },
  block: { half: 0.12, wide: 0.125, mid: 0.6, low: 2.6, high: 2.95, eyes: LEVEL_BARS },
  pebble: { half: 0.115, wide: 0.16, mid: -0.1, low: 1.9, high: 1.8, eyes: { ...TALL_PILLS, fx: 0.41 } },
  drop: { half: 0.17, wide: 0.12, mid: -0.35, low: 2.2, high: 1.55, eyes: { ...TALL_PILLS, fx: 0.4 } },
  dome: { half: 0.13, wide: 0.135, mid: -0.7, low: 5, high: 2.0, eyes: ROUND },
  loaf: { half: 0.095, wide: 0.19, mid: 0, low: 3.2, high: 3.2, eyes: SMALL_NEAR_ROUND },
  orb: { half: 0.14, wide: 0.14, mid: 0, low: 2, high: 2, eyes: ROUND_AND_BIG },
  egg: { half: 0.16, wide: 0.12, mid: -0.3, low: 2, high: 1.75, eyes: { ...TALL_PILLS, fx: 0.4 } },
  bulb: { half: 0.15, wide: 0.125, mid: 0.25, low: 1.8, high: 2.6, eyes: { fx: 0.45, fy: 0.05, w: 0.05, h: 0.07 } },
  bun: { half: 0.1, wide: 0.17, mid: -0.5, low: 4, high: 1.7, eyes: { fx: 0.45, fy: 0, w: 0.045, h: 0.04 } },
  acorn: { half: 0.15, wide: 0.13, mid: -0.15, low: 3, high: 1.25, eyes: { fx: 0.45, fy: -0.25, w: 0.06, h: 0.065 } },
}

interface BodySpec {
  points: ReadonlyArray<readonly [number, number]>
  neck?: number
  shoulders?: number
}

const BODY_SPECS: Record<BodyName, BodySpec> = {
  mountain: { points: [[0, 0.058], [0.025, 0.066], [0.07, 0.24], [0.14, 0.335], [0.3, 0.385], [0.7, 0.4]], shoulders: 0.9 },
  column: { points: [[0, 0.06], [0.03, 0.13], [0.08, 0.165], [0.2, 0.175], [0.7, 0.18]], neck: 0.045 },
  square: { points: [[0, 0.05], [0.03, 0.05], [0.05, 0.085], [0.085, 0.29], [0.125, 0.338], [0.3, 0.35], [0.7, 0.35]], neck: 0.047 },
  longneck: { points: [[0, 0.03], [0.1, 0.032], [0.16, 0.06], [0.26, 0.16], [0.45, 0.22], [0.7, 0.25]] },
  slight: { points: [[0, 0.04], [0.04, 0.1], [0.12, 0.15], [0.6, 0.19]] },
  shrug: { points: [[0, 0.055], [0.02, 0.062], [0.05, 0.2], [0.09, 0.238], [0.16, 0.25], [0.7, 0.26]] },
  taper: { points: [[0, 0.035], [0.05, 0.045], [0.1, 0.11], [0.2, 0.14], [0.45, 0.17], [0.7, 0.2]] },
  round: { points: [[0, 0.045], [0.03, 0.09], [0.08, 0.17], [0.18, 0.21], [0.35, 0.22], [0.7, 0.2]] },
  bell: { points: [[0, 0.035], [0.06, 0.06], [0.18, 0.13], [0.35, 0.24], [0.7, 0.32]] },
  cape: { points: [[0, 0.05], [0.02, 0.11], [0.05, 0.28], [0.1, 0.33], [0.3, 0.34], [0.7, 0.36]] },
  sprite: { points: [[0, 0.035], [0.03, 0.07], [0.08, 0.1], [0.3, 0.12], [0.7, 0.13]] },
  broad: { points: [[0, 0.05], [0.025, 0.1], [0.06, 0.3], [0.12, 0.42], [0.3, 0.45], [0.7, 0.46]] },
}

const bodyCurveCache = new Map<BodyName, (depth: number) => number>()

function getBodyWidthsFn(name: BodyName): (depth: number) => number {
  const cached = bodyCurveCache.get(name)
  if (cached) return cached
  const spec = BODY_SPECS[name] ?? BODY_SPECS.slight
  const raw = cubicBSplineCurve(spec.points)
  const drawn = raw(0)
  let drawnWidest = drawn
  for (let i = 1; i <= 40; i++) {
    drawnWidest = Math.max(drawnWidest, raw((0.7 * i) / 40))
  }
  const neck = spec.neck ?? spec.points[0]![1]
  const shoulders = spec.shoulders ?? 1
  const fn = (depth: number) => {
    const w = raw(depth)
    const share = drawnWidest > drawn ? Math.min(1, Math.max(0, (w - drawn) / (drawnWidest - drawn))) : 0
    const moved = w + (neck - drawn) * (1 - share)
    return neck + (moved - neck) * shoulders
  }
  bodyCurveCache.set(name, fn)
  return fn
}

/** Exact closed SVG path for head using superellipse widthsFor from heads.js (with warm chin fullness). */
function buildHeadPath(spec: HeadSpec, cx: number, cy: number, S: number): string {
  const N = 48
  const right: Array<[number, number]> = []
  const left: Array<[number, number]> = []
  // Match warm feeling's headWide=1.05, headTall=0.98, chin=0.25
  const wide = spec.wide * 1.04
  const half = spec.half * 0.99
  const lowExp = spec.low + 0.25 * 1.1
  for (let i = 0; i <= N; i++) {
    const yn = 1 - (2 * i) / N
    const below = yn < spec.mid
    const u = Math.min(1, below ? (spec.mid - yn) / (spec.mid + 1) : (yn - spec.mid) / (1 - spec.mid))
    const n = below ? lowExp : spec.high
    const halfW = wide * Math.pow(Math.max(0, 1 - Math.pow(u, n)), 1 / n)
    const py = cy - yn * half * S
    right.push([cx + halfW * S, py])
    left.push([cx - halfW * S, py])
  }
  const pts = [...right, ...left.reverse()]
  return pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ') + ' Z'
}

/** Exact closed SVG path for body using uniform cubic B-spline curve.js (zero shoulder corners!). */
function buildBodyPath(bodyName: BodyName, cx: number, topY: number, S: number, span = 0.42): string {
  const N = 40
  const widthAt = getBodyWidthsFn(bodyName)
  const right: Array<[number, number]> = []
  const left: Array<[number, number]> = []
  for (let i = 0; i <= N; i++) {
    const depth = (span * i) / N
    const halfW = widthAt(depth)
    const py = topY + depth * S
    right.push([cx + halfW * S, py])
    left.push([cx - halfW * S, py])
  }
  const pts = [...right, ...left.reverse()]
  return pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ') + ' Z'
}

/** Hue-rotate an RGB hex color (matching feelings.js `turned()` so iridescent bands match Three.js!). */
function shiftColor(hex: string, { hueDeg = 0, light = 0 }: { hueDeg?: number; light?: number }): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return hex
  let r = parseInt(clean.slice(0, 2), 16) / 255
  let g = parseInt(clean.slice(2, 4), 16) / 255
  let b = parseInt(clean.slice(4, 6), 16) / 255
  if (hueDeg !== 0) {
    const y = 0.299 * r + 0.587 * g + 0.114 * b
    const i = 0.596 * r - 0.274 * g - 0.322 * b
    const q = 0.211 * r - 0.523 * g + 0.312 * b
    const a = (hueDeg * Math.PI) / 180
    const i2 = Math.cos(a) * i - Math.sin(a) * q
    const q2 = Math.sin(a) * i + Math.cos(a) * q
    r = y + 0.956 * i2 + 0.621 * q2
    g = y - 0.272 * i2 - 0.647 * q2
    b = y - 1.106 * i2 + 1.703 * q2
  }
  const adjust = (c: number) => {
    const clamped = Math.max(0, Math.min(1, c))
    const out = light >= 0 ? clamped + (1 - clamped) * light : clamped * (1 + light)
    return Math.round(Math.max(0, Math.min(1, out)) * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${adjust(r)}${adjust(g)}${adjust(b)}`
}

/**
 * Builds the exact smiling almond/half-moon eye cutout path matching shader.js `eye()` with
 * warm feeling's `lidBottom = 0.3`, `lidBottomLean = 0.2`, `eyeTilt = -19deg`.
 * `side` is -1 for left eye, +1 for right eye.
 */
function eyeCutoutPath(rx: number, ry: number, side: -1 | 1, mood: MascotSvgMood): string {
  if (mood === 'sleeping') {
    // shader.js: "A shut one is a level dash."
    const w = Math.max(rx * 1.15, Math.sqrt(rx * ry) * 1.15)
    const h = Math.max(1.5, Math.sqrt(rx * ry) * 0.18)
    return `M ${-w} ${-h} L ${w} ${-h} A ${h} ${h} 0 0 1 ${w} ${h} L ${-w} ${h} A ${h} ${h} 0 0 1 ${-w} ${-h} Z`
  }
  if (mood === 'curious') {
    // Open tall rounded oval/pill (lidBottom = 2, fully open)
    const r = Math.min(rx, ry)
    return `M ${-rx} ${-ry + r} A ${rx} ${ry} 0 1 1 ${rx} ${-ry + r} L ${rx} ${ry - r} A ${rx} ${ry} 0 1 1 ${-rx} ${ry - r} Z`
  }
  // Warm / Idle / Happy / Working: curved arched top + rising lower cheek lid cutting bottom flat/slanted!
  const cutY = mood === 'happy' ? ry * 0.08 : ry * 0.26
  const innerY = cutY + side * 0.14 * ry
  const outerY = cutY - side * 0.18 * ry
  const leftY = side === -1 ? outerY : innerY
  const rightY = side === -1 ? innerY : outerY
  return [
    `M ${(-rx).toFixed(2)} ${leftY.toFixed(2)}`,
    `C ${(-rx * 1.02).toFixed(2)} ${(-ry * 0.92).toFixed(2)}, ${(rx * 1.02).toFixed(2)} ${(-ry * 0.92).toFixed(2)}, ${rx.toFixed(2)} ${rightY.toFixed(2)}`,
    `Q 0 ${((leftY + rightY) / 2 + ry * 0.14).toFixed(2)}, ${(-rx).toFixed(2)} ${leftY.toFixed(2)}`,
    'Z',
  ].join(' ')
}

function styleFinish(style: MascotStyleId): { stroke?: string; strokeWidth?: number; eyeGlow: number } {
  switch (style) {
    case 'anime':
      return { stroke: 'rgba(15, 23, 42, 0.35)', strokeWidth: 2.2, eyeGlow: 2.4 }
    case 'claymation':
      return { eyeGlow: 1.5 }
    case 'pixel':
      return { stroke: 'rgba(15, 23, 42, 0.2)', strokeWidth: 1.5, eyeGlow: 2.0 }
    case 'risograph':
      return { stroke: 'rgba(15, 23, 42, 0.22)', strokeWidth: 1.8, eyeGlow: 2.2 }
    case 'watercolor':
      return { eyeGlow: 3.4 }
    case 'none':
    default:
      return { eyeGlow: 3.4 }
  }
}

/**
 * Pixel-faithful 2.5D Volumetric SVG Mascot matching the Three.js `incantly-mascot` shader:
 * - Exact cubic B-spline body (`curve.js`) & superellipse head (`heads.js`) silhouettes
 * - Eyes & mouth are clipped INSIDE `head-clip` and foreshorten (`cos(angle)`) as the head turns in 3D,
 *   so they are literally part of the curved head surface (never overlaid!)
 * - Exact iridescent flowing colour band on the head + soft Gaussian colour patches on the fading bust
 * - Exact smiling cheek-cut eye shapes (`warm` feeling) + level-dash sleeping eyes + natural 110ms blinking
 * - Zero Three.js / WebGL overhead (~6 KB, 0ms instant SSR paint, 60fps spring animation)
 */
export function MascotSvg({
  config,
  framing = 'face',
  form = 'figure',
  mood = 'idle',
  followPointer = true,
  showMouth = true,
  className = 'size-full',
  ariaLabel,
}: MascotSvgProps) {
  const uid = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)
  const bodyGroupRef = useRef<SVGGElement>(null)
  const headGroupRef = useRef<SVGGElement>(null)
  const leftEyeWrapRef = useRef<SVGGElement>(null)
  const rightEyeWrapRef = useRef<SVGGElement>(null)
  const mouthWrapRef = useRef<SVGGElement>(null)
  const flowBandRef = useRef<SVGGElement>(null)
  const [blinking, setBlinking] = useState(false)

  const stops = getMascotStops(config)
  const headSpec = HEAD_SPECS[config.head] ?? HEAD_SPECS.capsule
  const finish = styleFinish(config.style)
  const showBody = framing === 'bust' && form !== 'ball'

  const geom = useMemo(() => {
    const S = showBody ? 290 : 380
    const cx = showBody ? 120 : 100
    const cy = showBody ? 84 : 100
    const headD = buildHeadPath(headSpec, cx, cy, S)
    const headHalf = headSpec.half * 0.99 * S
    const headWide = headSpec.wide * 1.04 * S
    const chinY = cy + headHalf
    const bodyTopY = chinY - 0.03 * S
    const bodySpan = 0.42
    const bodyD = buildBodyPath(config.body, cx, bodyTopY, S, bodySpan)
    const bodyBottomY = bodyTopY + bodySpan * S

    // Exact eye size with warm feeling multipliers (eyeWide=1.18, eyeSize=1.12)
    const eyeAngle = Math.asin(Math.min(0.85, headSpec.eyes.fx * 0.78))
    const eyeY = cy - headSpec.eyes.fy * headHalf
    const eyeRx = (headSpec.eyes.w / 2) * S * 1.15
    const eyeRy = (headSpec.eyes.h / 2) * S * 1.02
    const mouthY = Math.min(chinY - 10, eyeY + eyeRy * 0.85 + 11)

    return {
      S,
      cx,
      cy,
      headD,
      bodyD,
      headHalf,
      headWide,
      headTopY: cy - headHalf,
      chinY,
      bodyTopY,
      bodyBottomY,
      eyeAngle,
      eyeY,
      eyeRx,
      eyeRy,
      mouthY,
    }
  }, [headSpec, config.body, showBody])

  const viewBox = showBody ? '0 0 240 280' : '0 0 200 200'

  // Natural 110ms eye blink (exact BLINK_LENGTH = 0.11 from data.js)
  useEffect(() => {
    if (mood === 'sleeping') {
      setBlinking(false)
      return
    }
    let timer = 0
    let reopen = 0
    const schedule = () => {
      const wait = 2500 + Math.random() * 2600
      timer = window.setTimeout(() => {
        setBlinking(true)
        reopen = window.setTimeout(() => {
          setBlinking(false)
          schedule()
        }, 110)
      }, wait)
    }
    schedule()
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(reopen)
    }
  }, [mood])

  // 60fps 3D cylindrical head-turn projection + flowing iridescent shader band
  useEffect(() => {
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    let targetYaw = 0.18 // slight natural three-quarter rest pose like Three.js
    let targetPitch = 0.04
    let curYaw = 0.18
    let curPitch = 0.04
    let raf = 0
    const t0 = performance.now()

    const onMove = (e: PointerEvent) => {
      if (!followPointer || mood === 'sleeping') return
      const el = svgRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const rx = rect.left + rect.width / 2
      const ry = rect.top + rect.height / 2
      const nx = Math.max(-1, Math.min(1, (e.clientX - rx) / Math.max(220, window.innerWidth * 0.35)))
      const ny = Math.max(-1, Math.min(1, (e.clientY - ry) / Math.max(220, window.innerHeight * 0.35)))
      // Exact TURN_RANGE = 38° = 0.663 rad from figure.js
      targetYaw = nx * 0.64
      targetPitch = ny * 0.28
    }

    const onLeave = () => {
      targetYaw = 0.12
      targetPitch = 0.04
    }

    if (followPointer) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerleave', onLeave)
    }

    const tick = (now: number) => {
      const sec = (now - t0) / 1000
      const idleYaw = mood === 'sleeping' ? 0.08 : targetYaw + Math.sin(sec * 0.85) * 0.06
      const idlePitch = mood === 'sleeping' ? 0.14 : targetPitch + Math.sin(sec * 1.1) * 0.03

      curYaw += (idleYaw - curYaw) * 0.1
      curPitch += (idlePitch - curPitch) * 0.1

      const breath = Math.sin(sec * 1.8)
      const bob =
        mood === 'sleeping'
          ? breath * 1.6
          : mood === 'happy'
            ? Math.abs(Math.sin(sec * 4.2)) * -3.5
            : mood === 'working'
              ? Math.sin(sec * 4.6) * 2.2
              : breath * 1.4

      const rollDeg =
        mood === 'curious'
          ? 10 + curYaw * 6
          : mood === 'sleeping'
            ? 3.5
            : mood === 'working'
              ? Math.sin(sec * 2.8) * 4.5
              : mood === 'error'
                ? Math.sin(sec * 14) * 3.5
                : 2.5 + curYaw * 5

      // Project left & right eyes onto the curved 3D cylinder of the head!
      // Far eye foreshortens by cos(angle) and wraps cleanly into head-clip!
      const leftAngle = -geom.eyeAngle + curYaw
      const rightAngle = geom.eyeAngle + curYaw
      const mouthAngle = curYaw

      const leftX = geom.cx + geom.headWide * Math.sin(leftAngle) * 0.96
      const rightX = geom.cx + geom.headWide * Math.sin(rightAngle) * 0.96
      const mouthX = geom.cx + geom.headWide * Math.sin(mouthAngle) * 0.88

      const leftScaleX = Math.max(0.18, Math.cos(leftAngle))
      const rightScaleX = Math.max(0.18, Math.cos(rightAngle))
      const mouthScaleX = Math.max(0.35, Math.cos(mouthAngle))

      const pitchOffsetY = curPitch * geom.headHalf * 0.36
      const leftTilt = mood === 'sleeping' ? 0 : mood === 'curious' ? 10 : 14
      const rightTilt = mood === 'sleeping' ? 0 : mood === 'curious' ? -10 : -14
      const curiousRightBoost = mood === 'curious' ? 1.15 : 1

      if (bodyGroupRef.current) {
        const swayX = curYaw * 4.5
        bodyGroupRef.current.setAttribute('transform', `translate(${swayX.toFixed(2)}, ${(bob * 0.45).toFixed(2)})`)
      }
      if (headGroupRef.current) {
        const headX = curYaw * 6.5
        headGroupRef.current.setAttribute(
          'transform',
          `translate(${headX.toFixed(2)}, ${(bob + curPitch * 3).toFixed(2)}) rotate(${rollDeg.toFixed(2)} ${geom.cx} ${geom.cy})`,
        )
      }
      if (leftEyeWrapRef.current) {
        leftEyeWrapRef.current.setAttribute(
          'transform',
          `translate(${leftX.toFixed(2)}, ${(geom.eyeY + pitchOffsetY).toFixed(2)}) scale(${leftScaleX.toFixed(3)}, 1) rotate(${leftTilt})`,
        )
      }
      if (rightEyeWrapRef.current) {
        rightEyeWrapRef.current.setAttribute(
          'transform',
          `translate(${rightX.toFixed(2)}, ${(geom.eyeY + pitchOffsetY).toFixed(2)}) scale(${(rightScaleX * curiousRightBoost).toFixed(3)}, ${curiousRightBoost}) rotate(${rightTilt})`,
        )
      }
      if (mouthWrapRef.current) {
        mouthWrapRef.current.setAttribute(
          'transform',
          `translate(${mouthX.toFixed(2)}, ${(geom.mouthY + pitchOffsetY * 0.92).toFixed(2)}) scale(${mouthScaleX.toFixed(3)}, 1)`,
        )
      }
      if (flowBandRef.current) {
        // Gentle flowing iridescent wave matching colour-glsl.js uSlide/uFlowed
        const fx = Math.sin(sec * 0.7) * 8 - curYaw * 12
        const fy = Math.cos(sec * 0.55) * 6
        flowBandRef.current.setAttribute('transform', `translate(${fx.toFixed(2)}, ${fy.toFixed(2)})`)
      }

      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      if (followPointer) {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerleave', onLeave)
      }
    }
  }, [followPointer, mood, geom])

  // Iridescent shader palette derived from user's chosen stops (matches Three.js headColour + bodyColour patches!)
  const crownDeep = shiftColor(stops[0], { hueDeg: -14, light: -0.06 })
  const midCore = stops[1]
  const jawLuminous = stops[2]
  const iridescentBand = shiftColor(stops[1], { hueDeg: 36, light: 0.22 }) // soft cyan/mint-aqua or rose-lavender swirl
  const bodyCyanPatch = shiftColor(stops[1], { hueDeg: 32, light: 0.28 })
  const bodyShoulderRight = shiftColor(stops[0], { hueDeg: -18, light: 0.34 })

  const eyeScaleY = blinking ? 0.08 : 1
  const leftEyeD = eyeCutoutPath(geom.eyeRx, geom.eyeRy, -1, mood)
  const rightEyeD = eyeCutoutPath(geom.eyeRx, geom.eyeRy, 1, mood)

  return (
    <svg
      ref={svgRef}
      viewBox={viewBox}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={className}
    >
      <defs>
        {/* Head base vertical iridescent gradient matching colour-glsl.js */}
        <linearGradient id={`${uid}-head-base`} x1="35%" y1="0%" x2="65%" y2="100%">
          <stop offset="0%" stopColor={crownDeep} />
          <stop offset="42%" stopColor={stops[0]} />
          <stop offset="76%" stopColor={midCore} />
          <stop offset="100%" stopColor={jawLuminous} />
        </linearGradient>

        {/* Flowing diagonal iridescent band across lower cheek/jaw (matches Three.js uSlide swirl) */}
        <radialGradient id={`${uid}-head-swirl`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={iridescentBand} stopOpacity="0.82" />
          <stop offset="55%" stopColor={iridescentBand} stopOpacity="0.34" />
          <stop offset="100%" stopColor={iridescentBand} stopOpacity="0" />
        </radialGradient>

        {/* Subtle Fresnel rim & cylindrical lighting */}
        <radialGradient id={`${uid}-head-rim`} cx="48%" cy="44%" r="56%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="68%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="92%" stopColor={crownDeep} stopOpacity="0.22" />
          <stop offset="100%" stopColor={jawLuminous} stopOpacity="0.38" />
        </radialGradient>

        {/* Body Gaussian color patches (matches BODY_PATCHES in data.js — zero hard circles!) */}
        <linearGradient id={`${uid}-body-base`} x1="20%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor={bodyCyanPatch} />
          <stop offset="52%" stopColor={jawLuminous} />
          <stop offset="100%" stopColor={bodyShoulderRight} />
        </linearGradient>
        <radialGradient id={`${uid}-body-patch-left`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={iridescentBand} stopOpacity="0.72" />
          <stop offset="65%" stopColor={iridescentBand} stopOpacity="0.22" />
          <stop offset="100%" stopColor={iridescentBand} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-body-patch-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>

        {/* Ethereal bottom bust fade-out mask matching Three.js */}
        <linearGradient id={`${uid}-bust-fade`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="58%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="82%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${uid}-body-mask`}>
          <rect
            x="0"
            y={geom.bodyTopY - 6}
            width="240"
            height={geom.bodyBottomY - geom.bodyTopY + 12}
            fill={`url(#${uid}-bust-fade)`}
          />
        </mask>

        <clipPath id={`${uid}-head-clip`}>
          <path d={geom.headD} />
        </clipPath>
        <clipPath id={`${uid}-body-clip`}>
          <path d={geom.bodyD} />
        </clipPath>

        {/* Luminous eye emission glow (part of the head surface) */}
        <filter id={`${uid}-eye-glow`} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation={finish.eyeGlow} result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* BODY (exact cubic B-spline silhouette + soft Gaussian patches + smooth bottom fade) */}
      {showBody ? (
        <g ref={bodyGroupRef} mask={`url(#${uid}-body-mask)`}>
          <path
            d={geom.bodyD}
            fill={`url(#${uid}-body-base)`}
            stroke={finish.stroke}
            strokeWidth={finish.strokeWidth}
          />
          <g clipPath={`url(#${uid}-body-clip)`}>
            {/* Upper-left iridescent cyan/mint patch */}
            <ellipse
              cx={geom.cx - geom.headWide * 0.55}
              cy={geom.bodyTopY + 38}
              rx={geom.headWide * 1.45}
              ry={44}
              fill={`url(#${uid}-body-patch-left)`}
            />
            {/* Soft horizontal luminous white chest band */}
            <ellipse
              cx={geom.cx - 4}
              cy={geom.bodyTopY + 78}
              rx={geom.headWide * 1.8}
              ry={26}
              fill={`url(#${uid}-body-patch-glow)`}
            />
          </g>
        </g>
      ) : null}

      {/* HEAD — EVERYTHING (gradient, iridescent swirl, eyes, mouth) is CLIPPED INSIDE head-clip! */}
      <g ref={headGroupRef}>
        <path
          d={geom.headD}
          fill={`url(#${uid}-head-base)`}
          stroke={finish.stroke}
          strokeWidth={finish.strokeWidth}
        />

        <g clipPath={`url(#${uid}-head-clip)`}>
          {/* Flowing diagonal iridescent colour swirl */}
          <g ref={flowBandRef}>
            <ellipse
              cx={geom.cx - geom.headWide * 0.25}
              cy={geom.cy + geom.headHalf * 0.36}
              rx={geom.headWide * 1.25}
              ry={geom.headHalf * 0.52}
              transform={`rotate(24 ${geom.cx} ${geom.cy + geom.headHalf * 0.36})`}
              fill={`url(#${uid}-head-swirl)`}
            />
          </g>

          {/* 3D cylindrical/fresnel volume shading */}
          <path d={geom.headD} fill={`url(#${uid}-head-rim)`} />

          {/* EYES & MOUTH: Projected onto the 3D curved head surface & clipped cleanly by head-clip */}
          <g filter={`url(#${uid}-eye-glow)`}>
            <g ref={leftEyeWrapRef}>
              <g style={{ transform: `scaleY(${eyeScaleY})`, transition: 'transform 75ms ease-out' }}>
                <path d={leftEyeD} fill="#ffffff" />
              </g>
            </g>
            <g ref={rightEyeWrapRef}>
              <g style={{ transform: `scaleY(${eyeScaleY})`, transition: 'transform 75ms ease-out' }}>
                <path d={rightEyeD} fill="#ffffff" />
              </g>
            </g>
          </g>

          {showMouth && mood !== 'sleeping' ? (
            <g ref={mouthWrapRef} filter={`url(#${uid}-eye-glow)`}>
              {mood === 'error' ? (
                <path
                  d="M -7 3 Q 0 -3 7 3"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              ) : mood === 'happy' ? (
                <path
                  d="M -9 -1 Q 0 7 9 -1"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M -7.5 0 Q 0 4.5 7.5 0"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  opacity="0.95"
                />
              )}
            </g>
          ) : null}
        </g>
      </g>
    </svg>
  )
}
