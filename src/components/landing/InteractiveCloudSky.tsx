'use client'

import { useEffect, useRef } from 'react'
import { heroArrowState } from './heroArrowState'

type PuffSpec = {
  ox: number
  oy: number
  r: number
  /** Draws a soft cel-shaded shadow crescent under this puff to sculpt interior cloud billows */
  layered?: boolean
  /** Draws a crisp pure-white sunlit crown cap along the upper rim */
  crown?: boolean
}

type CloudSpec = {
  x: number
  y: number
  speed: number
  /** 0 = crisp foreground, 1 = softer distant sky layer */
  depth: number
  phase: number
  puffs: PuffSpec[]
}

type PuffState = {
  dx: number
  dy: number
  vx: number
  vy: number
  scale: number
  vScale: number
  /** Temporary parting amount (0..1) as the arrow opens a path through the cloud */
  partFade: number
}

type CartoonPoof = {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  r: number
  rot: number
  vRot: number
}

const CANVAS_W = 1280
const CANVAS_H = 720
const POOF_POOL = 12

type CloudShape = 'plump' | 'streamer' | 'pyramid' | 'mini' | 'wideCumulus'

/**
 * Builds lineless cel-shaded cartoon cloud clusters with varied organic silhouettes
 * (plump ovals, long horizontal streamers, tall cumulus pyramids, and cute mini puffs).
 */
function makeCartoonCloud(
  x: number,
  y: number,
  scale: number,
  speed: number,
  depth: number,
  phase: number,
  shape: CloudShape,
): CloudSpec {
  const layouts: Record<CloudShape, PuffSpec[]> = {
    // Classic plump oval cumulus
    plump: [
      { ox: -84, oy: 12, r: 34 },
      { ox: -44, oy: 20, r: 42 },
      { ox: 8, oy: 20, r: 44 },
      { ox: 58, oy: 16, r: 38 },
      { ox: 90, oy: 8, r: 30 },
      { ox: -52, oy: -10, r: 38, crown: true },
      { ox: -4, oy: -24, r: 46, crown: true, layered: true },
      { ox: 46, oy: -12, r: 36, crown: true, layered: true },
      { ox: -14, oy: 6, r: 36, layered: true },
    ],
    // Long undulating horizontal streamer cloud
    streamer: [
      { ox: -148, oy: 12, r: 22 },
      { ox: -112, oy: 8, r: 30, crown: true },
      { ox: -68, oy: 14, r: 32 },
      { ox: -22, oy: 18, r: 38, layered: true },
      { ox: 26, oy: 12, r: 36 },
      { ox: 74, oy: 14, r: 38 },
      { ox: 122, oy: 10, r: 32 },
      { ox: 158, oy: 6, r: 20 },
      { ox: -40, oy: -6, r: 32, crown: true },
      { ox: 44, oy: -16, r: 40, crown: true, layered: true },
      { ox: 94, oy: -10, r: 36, crown: true, layered: true },
    ],
    // Classic tall cumulus pyramid with tapering wing puffs
    pyramid: [
      { ox: -126, oy: 26, r: 24 },
      { ox: -86, oy: 24, r: 36 },
      { ox: -36, oy: 28, r: 48 },
      { ox: 22, oy: 28, r: 46 },
      { ox: 76, oy: 24, r: 38 },
      { ox: 118, oy: 26, r: 24 },
      { ox: -56, oy: -4, r: 40, crown: true },
      { ox: 48, oy: -2, r: 42, crown: true },
      { ox: -8, oy: -36, r: 50, crown: true, layered: true },
      { ox: -18, oy: 4, r: 42, layered: true },
      { ox: 28, oy: 8, r: 38, layered: true },
    ],
    // Cute compact 5-lobe companion puff
    mini: [
      { ox: -32, oy: 6, r: 20 },
      { ox: 0, oy: 12, r: 26 },
      { ox: 32, oy: 6, r: 22 },
      { ox: -14, oy: -12, r: 24, crown: true },
      { ox: 16, oy: -10, r: 22, crown: true, layered: true },
    ],
    // Sweeping wide foreground cumulus bank
    wideCumulus: [
      { ox: -146, oy: 22, r: 30 },
      { ox: -102, oy: 22, r: 44 },
      { ox: -48, oy: 28, r: 52 },
      { ox: 12, oy: 28, r: 54 },
      { ox: 72, oy: 24, r: 48 },
      { ox: 122, oy: 20, r: 36 },
      { ox: 156, oy: 18, r: 24 },
      { ox: -78, oy: -6, r: 44, crown: true },
      { ox: -22, oy: -32, r: 56, crown: true, layered: true },
      { ox: 40, oy: -22, r: 48, crown: true, layered: true },
      { ox: 92, oy: -4, r: 38, crown: true },
      { ox: 2, oy: 6, r: 44, layered: true },
    ],
  }

  return {
    x,
    y,
    speed,
    depth,
    phase,
    puffs: layouts[shape].map((p) => ({
      ...p,
      ox: p.ox * scale,
      oy: p.oy * scale,
      r: p.r * scale,
    })),
  }
}

const CLOUDS: CloudSpec[] = [
  // Upper sky framing clouds (plump left + stretched horizontal streamer right)
  makeCartoonCloud(165, 118, 0.85, 8, 0.65, 0.4, 'plump'),
  makeCartoonCloud(1020, 128, 0.92, 10, 0.6, 2.1, 'streamer'),
  // Cute floating mini companion puffs
  makeCartoonCloud(1080, 265, 0.9, 12, 0.45, 3.0, 'mini'),
  makeCartoonCloud(115, 295, 0.92, 13, 0.35, 1.2, 'mini'),
  // Mid-edge clouds framing the hero headline
  makeCartoonCloud(1110, 470, 0.96, 15, 0.22, 3.6, 'pyramid'),
  // Foreground wide cumulus clouds along the lower sky
  makeCartoonCloud(225, 595, 1.12, 18, 0.05, 4.8, 'wideCumulus'),
  makeCartoonCloud(875, 625, 1.08, 20, 0.0, 5.6, 'plump'),
]

/**
 * Interactive lineless cel-shaded cartoon cloud sky.
 *
 * - Pure vector-cartoon 3-tone cel shading (bright white sunlit crowns,
 *   luminous ice-white body fills, crisp sky-blue underside & interior billow
 *   shadow crescents — zero dark ink outlines).
 * - Fixed-resolution 2D canvas (never reallocates `canvas.width`/`height` on
 *   resize -> zero black flashing/blinking).
 * - An autonomous gliding arrow slices through clouds: puffs bounce and part
 *   sideways with lively cartoon squash-and-stretch, spawning crisp cel-shaded
 *   3-lobe cloud puffs that swell and vanish cleanly.
 */
export function InteractiveCloudSky({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    // Allocate internal 2D buffer ONCE on mount — never reallocated on resize!
    canvas.width = CANVAS_W
    canvas.height = CANVAS_H

    // Pre-bake bright Incantly cartoon-blue sky gradient onto offscreen canvas
    const skyBg = document.createElement('canvas')
    skyBg.width = CANVAS_W
    skyBg.height = CANVAS_H
    const sctx = skyBg.getContext('2d')
    if (sctx) {
      const grad = sctx.createLinearGradient(0, 0, 0, CANVAS_H)
      grad.addColorStop(0, '#449DF5')
      grad.addColorStop(0.52, '#62B3FA')
      grad.addColorStop(1, '#84C6FC')
      sctx.fillStyle = grad
      sctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

      const sun = sctx.createRadialGradient(
        CANVAS_W * 0.8,
        CANVAS_H * 0.08,
        8,
        CANVAS_W * 0.8,
        CANVAS_H * 0.08,
        CANVAS_W * 0.36,
      )
      sun.addColorStop(0, 'rgba(255, 252, 238, 0.34)')
      sun.addColorStop(0.55, 'rgba(255, 250, 232, 0.08)')
      sun.addColorStop(1, 'rgba(255, 250, 232, 0)')
      sctx.fillStyle = sun
      sctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const cloudX = CLOUDS.map((c) => c.x)
    const puffStates: PuffState[][] = CLOUDS.map((c) =>
      c.puffs.map(() => ({
        dx: 0,
        dy: 0,
        vx: 0,
        vy: 0,
        scale: 1,
        vScale: 0,
        partFade: 0,
      })),
    )

    const poofs: CartoonPoof[] = Array.from({ length: POOF_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      r: 14,
      rot: 0,
      vRot: 0,
    }))
    let poofIdx = 0
    let poofSide = 1
    let spawnCooldown = 0
    const trail: Array<{ x: number; y: number }> = []
    let arrowX = CANVAS_W * 0.5
    let arrowY = CANVAS_H * 0.47
    let arrowAngle = 0
    let diveMix = 0

    const arrowAt = (t: number) => {
      const x = CANVAS_W * 0.5 + Math.sin(t * 0.36) * (CANVAS_W * 0.44) + Math.sin(t * 0.14) * 55
      const y = CANVAS_H * 0.47 + Math.sin(t * 0.54 + 0.5) * (CANVAS_H * 0.28) + Math.cos(t * 0.22) * 34
      return { x, y }
    }

    const drawCartoonCloud = (
      cx: number,
      cy: number,
      cloud: CloudSpec,
      states: PuffState[],
    ) => {
      const far = cloud.depth > 0.5
      // Lineless 3-tone cel-shaded cartoon palette matching the bright sky
      const deepShadow = far ? '#9ACBF9' : '#A4D0FB'
      const midShadow = far ? '#C0E1FD' : '#C5E4FE'
      const bodyFill = far ? '#E4F3FF' : '#EFF8FF'
      const crownHighlight = far ? '#F5FAFF' : '#FFFFFF'

      const circles = cloud.puffs.map((p, i) => {
        const st = states[i]!
        const partScale = 1 - st.partFade * 0.28
        return {
          x: cx + p.ox + st.dx,
          y: cy + p.oy + st.dy,
          r: Math.max(7, p.r * st.scale * partScale),
          layered: p.layered,
          crown: p.crown,
        }
      })

      ctx.globalAlpha = 1

      // 1. Crisp sky-blue lower belly shadow rim (offset slightly down for scalloped bottom cel-shadow)
      ctx.fillStyle = deepShadow
      for (const c of circles) {
        ctx.beginPath()
        ctx.arc(c.x, c.y + c.r * 0.1, c.r * 0.99, 0, Math.PI * 2)
        ctx.fill()
      }

      // 2. Soft periwinkle mid-shadow base silhouette
      ctx.fillStyle = midShadow
      for (const c of circles) {
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // 3. Luminous ice-white body fills (offset up-left inside each puff to leave clean cel-shaded underside crescents)
      for (const c of circles) {
        if (c.layered) continue
        ctx.save()
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2)
        ctx.clip()

        ctx.beginPath()
        ctx.arc(c.x - c.r * 0.06, c.y - c.r * 0.16, c.r * 0.96, 0, Math.PI * 2)
        ctx.fillStyle = bodyFill
        ctx.fill()

        if (c.crown) {
          ctx.beginPath()
          ctx.arc(c.x - c.r * 0.12, c.y - c.r * 0.24, c.r * 0.88, 0, Math.PI * 2)
          ctx.fillStyle = crownHighlight
          ctx.fill()
        }
        ctx.restore()
      }

      // 4. Sculpted interior layered billows (soft cel-shadow crescent beneath each foreground puff dome)
      for (const c of circles) {
        if (!c.layered) continue
        // Soft curved billow shadow tucked underneath this puff
        ctx.beginPath()
        ctx.arc(c.x + c.r * 0.05, c.y + c.r * 0.16, c.r * 0.96, 0, Math.PI * 2)
        ctx.fillStyle = midShadow
        ctx.fill()

        // Main puff body overlapping its own shadow crescent
        ctx.save()
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.r * 0.96, 0, Math.PI * 2)
        ctx.fillStyle = bodyFill
        ctx.fill()
        ctx.clip()

        // Pure white sunlit crown highlight along the top-left ridge
        if (c.crown) {
          ctx.beginPath()
          ctx.arc(c.x - c.r * 0.12, c.y - c.r * 0.24, c.r * 0.86, 0, Math.PI * 2)
          ctx.fillStyle = crownHighlight
          ctx.fill()
        }
        ctx.restore()
      }
    }

    const drawCartoonPoof = (p: CartoonPoof, tNorm: number) => {
      // Pops in, swells, then shrinks cleanly to zero (opaque lineless 3-lobe cel puff)
      const env = tNorm < 0.22 ? tNorm / 0.22 : Math.max(0, 1 - (tNorm - 0.22) / 0.78)
      const r = p.r * (0.25 + env * 0.95)
      if (r < 2.2) return

      const lobes = [
        { ox: -r * 0.44, oy: r * 0.14, rr: r * 0.6 },
        { ox: r * 0.44, oy: r * 0.14, rr: r * 0.56 },
        { ox: 0, oy: -r * 0.22, rr: r * 0.7 },
      ]
      ctx.save()
      ctx.globalAlpha = 1
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)

      // Soft powder-blue cel-shaded underside
      ctx.fillStyle = '#B8DCFC'
      for (const l of lobes) {
        ctx.beginPath()
        ctx.arc(l.ox, l.oy + l.rr * 0.14, l.rr, 0, Math.PI * 2)
        ctx.fill()
      }
      // Crisp white top puff fill
      ctx.fillStyle = '#F7FBFF'
      for (const l of lobes) {
        ctx.beginPath()
        ctx.arc(l.ox, l.oy - l.rr * 0.04, l.rr * 0.94, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }

    const drawFrame = (dt: number, elapsed: number) => {
      ctx.drawImage(skyBg, 0, 0)

      const sy = typeof window !== 'undefined' ? Math.max(0, window.scrollY) : 0
      const diving = !reduceMotion && sy > 12
      heroArrowState.diving = diving
      diveMix += ((diving ? 1 : 0) - diveMix) * (1 - Math.exp(-9 * dt))

      const freePos = arrowAt(elapsed)
      const freeNext = arrowAt(elapsed + 0.04)
      const targetX = diving ? arrowX : freePos.x
      const targetY = diving ? CANVAS_H + 50 : freePos.y

      const prevX = arrowX
      const prevY = arrowY
      if (diveMix < 0.02) {
        arrowX = freePos.x
        arrowY = freePos.y
        heroArrowState.normX = Math.max(0.12, Math.min(0.88, arrowX / CANVAS_W))
      } else {
        const pull = 1 - Math.exp(-(diving ? 5.5 : 8) * dt)
        arrowX += (targetX - arrowX) * pull
        arrowY += (targetY - arrowY) * pull
      }

      const pos = { x: arrowX, y: arrowY }
      const vx = diveMix < 0.02 ? freeNext.x - freePos.x : (arrowX - prevX) / Math.max(dt, 0.001)
      const vy = diveMix < 0.02 ? freeNext.y - freePos.y : (arrowY - prevY) / Math.max(dt, 0.001)
      const vLen = Math.hypot(vx, vy) || 1
      const dirX = vx / vLen
      const dirY = vy / vLen
      const perpX = -dirY
      const perpY = dirX
      const desiredAngle = Math.atan2(vy, vx)
      let angDiff = desiredAngle - arrowAngle
      while (angDiff > Math.PI) angDiff -= Math.PI * 2
      while (angDiff < -Math.PI) angDiff += Math.PI * 2
      arrowAngle += angDiff * (1 - Math.exp(-12 * dt))
      const angle = arrowAngle

      if (!reduceMotion) {
        trail.push({ x: pos.x, y: pos.y })
        if (trail.length > 24) trail.shift()
      }

      // 1. Update & draw cartoon clouds
      let insideCloud = false
      for (let ci = 0; ci < CLOUDS.length; ci += 1) {
        const cloud = CLOUDS[ci]!
        if (!reduceMotion) {
          cloudX[ci] = cloudX[ci]! + cloud.speed * dt
          if (cloudX[ci]! > CANVAS_W + 260) cloudX[ci] = -260
        }
        const cy = cloud.y + (reduceMotion ? 0 : Math.sin(elapsed * 0.4 + cloud.phase) * 7)
        const states = puffStates[ci]!

        if (!reduceMotion) {
          for (let pi = 0; pi < cloud.puffs.length; pi += 1) {
            const p = cloud.puffs[pi]!
            const st = states[pi]!
            const wx = cloudX[ci]! + p.ox + st.dx
            const wy = cy + p.oy + st.dy
            const rx = wx - pos.x
            const ry = wy - pos.y
            const dist = Math.hypot(rx, ry)
            const hitRadius = (128 + p.r * 0.85) * (1 - cloud.depth * 0.35)

            if (dist < hitRadius) {
              insideCloud = true
              const intensity = Math.max(0, 1 - dist / hitRadius)
              const depthFactor = 1 - cloud.depth * 0.45
              const side = rx * perpX + ry * perpY >= 0 ? 1 : -1
              const lateralPush = intensity * depthFactor * 600 * dt
              const radX = dist > 1 ? rx / dist : perpX * side
              const radY = dist > 1 ? ry / dist : perpY * side

              st.vx += (perpX * side * 0.78 + radX * 0.22) * lateralPush + dirX * intensity * 85 * dt
              st.vy += (perpY * side * 0.78 + radY * 0.22) * lateralPush + dirY * intensity * 85 * dt

              // Bouncy cartoon puff swell + slight parting shrink
              st.vScale += intensity * depthFactor * 3.1 * dt
              st.partFade = Math.min(0.55, st.partFade + intensity * depthFactor * 2.5 * dt)
            } else {
              st.partFade = Math.max(0, st.partFade - 0.42 * dt)
            }

            // Spring-bounce recovery
            const k = 10.5
            const damp = Math.exp(-3.0 * dt)
            st.vx = (st.vx - st.dx * k * dt) * damp
            st.vy = (st.vy - st.dy * k * dt) * damp
            st.dx += st.vx * dt
            st.dy += st.vy * dt

            st.vScale = (st.vScale - (st.scale - 1) * 14 * dt) * Math.exp(-3.4 * dt)
            st.scale = Math.max(0.84, Math.min(1.36, st.scale + st.vScale * dt))
          }
        }

        drawCartoonCloud(cloudX[ci]!, cy, cloud, states)
      }

      // 2. Spawn & draw crisp, well-spaced lineless cartoon wake poofs
      if (!reduceMotion) {
        spawnCooldown -= dt
        if (insideCloud && spawnCooldown <= 0) {
          spawnCooldown = 0.22
          poofSide = -poofSide
          const p = poofs[poofIdx % POOF_POOL]!
          poofIdx += 1
          p.active = true
          p.x = pos.x + perpX * poofSide * (14 + Math.random() * 10)
          p.y = pos.y + perpY * poofSide * (14 + Math.random() * 10)
          p.vx = perpX * poofSide * (36 + Math.random() * 22) - dirX * (18 + Math.random() * 12)
          p.vy = perpY * poofSide * (36 + Math.random() * 22) - dirY * (18 + Math.random() * 12) - 10
          p.age = 0
          p.life = 0.85 + Math.random() * 0.35
          p.r = 12 + Math.random() * 7
          p.rot = Math.random() * Math.PI * 2
          p.vRot = (Math.random() - 0.5) * 1.1
        }

        for (let i = 0; i < POOF_POOL; i += 1) {
          const p = poofs[i]!
          if (!p.active) continue
          p.age += dt
          if (p.age >= p.life) {
            p.active = false
            continue
          }
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vx *= Math.exp(-1.5 * dt)
          p.vy *= Math.exp(-1.5 * dt)
          p.rot += p.vRot * dt
          drawCartoonPoof(p, p.age / p.life)
        }

        // 3. Soft dashed breeze trail
        if (trail.length > 2) {
          ctx.save()
          ctx.beginPath()
          for (let i = 0; i < trail.length; i += 1) {
            const pt = trail[i]!
            if (i === 0) ctx.moveTo(pt.x, pt.y)
            else ctx.lineTo(pt.x, pt.y)
          }
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)'
          ctx.lineWidth = 2.4
          ctx.lineCap = 'round'
          ctx.setLineDash([7, 9])
          ctx.stroke()
          ctx.restore()
        }

        // 4. Clean white gliding paper-arrow with soft sky-blue shadow
        ctx.save()
        ctx.translate(pos.x, pos.y)
        ctx.rotate(angle)
        ctx.shadowColor = 'rgba(28, 88, 168, 0.28)'
        ctx.shadowBlur = 10
        ctx.shadowOffsetY = 3
        ctx.beginPath()
        ctx.moveTo(18, 0)
        ctx.lineTo(-13, -11)
        ctx.lineTo(-6, 0)
        ctx.lineTo(-13, 11)
        ctx.closePath()
        ctx.fillStyle = '#FFFFFF'
        ctx.fill()
        ctx.restore()
      }

      ctx.globalAlpha = 1
    }

    const start = performance.now()
    drawFrame(0.016, 0)
    if (reduceMotion) return

    let raf = 0
    let last = start
    let visible = true
    const loop = (now: number) => {
      if (!visible) {
        raf = 0
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      drawFrame(dt, (now - start) / 1000)
      raf = requestAnimationFrame(loop)
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            ([entry]) => {
              visible = entry.isIntersecting
              if (visible && !raf) {
                last = performance.now()
                raf = requestAnimationFrame(loop)
              }
            },
            { threshold: 0.01 },
          )
        : null
    observer?.observe(canvas)
    raf = requestAnimationFrame(loop)

    return () => {
      visible = false
      cancelAnimationFrame(raf)
      observer?.disconnect()
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'hidden', pointerEvents: 'none' }}
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full object-cover"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', objectFit: 'cover' }}
      />
    </div>
  )
}
