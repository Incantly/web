'use client'

import { useEffect, useRef } from 'react'

// ---------------------------------------------------------------------------
// Procedural cumulus billow-puff texture synthesizer (same FBM + billow noise
// + top-down sun self-shadowing + silver-lining math as the GLSL cloud shader,
// pre-baked once into offscreen 2D canvases so runtime is < 2ms/frame and
// never reallocates a WebGL/GPU framebuffer on browser resize).
// ---------------------------------------------------------------------------

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 41.31 + iy * 289.17) * 26737.367
  return n - Math.floor(n)
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy
}

function fbm(x: number, y: number): number {
  let sum = 0
  let amp = 0.5
  let px = x
  let py = y
  for (let i = 0; i < 4; i += 1) {
    sum += amp * vnoise(px, py)
    const nx = (0.8 * px + 0.6 * py) * 2.03 + 19.19
    const ny = (-0.6 * px + 0.8 * py) * 2.03 + 19.19
    px = nx
    py = ny
    amp *= 0.5
  }
  return sum
}

/** Sharp cauliflower-top billow noise (identical to GLSL shader). */
function billow(x: number, y: number): number {
  let sum = 0
  let amp = 0.5
  let px = x
  let py = y
  for (let i = 0; i < 5; i += 1) {
    sum += amp * (1 - Math.abs(2 * vnoise(px, py) - 1))
    const nx = (0.8 * px + 0.6 * py) * 2.11 + 13.37
    const ny = (-0.6 * px + 0.8 * py) * 2.11 + 13.37
    px = nx
    py = ny
    amp *= 0.5
  }
  return sum
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function puffDensity(nx: number, ny: number, seed: number, flatBase: boolean): number {
  // Asymmetric cumulus envelope: round dome top, flatter underside
  const ry = flatBase && ny > 0 ? 0.58 : 0.92
  const env = 1 - Math.hypot(nx / 0.92, ny / ry)
  if (env < -0.35) return 0
  let dx = nx * 2.15 + seed
  let dy = ny * 2.15 + seed * 0.73
  dx += 0.55 * fbm(dx * 1.35, dy * 1.35)
  dy += 0.55 * fbm(dx * 1.35 + 7.7, dy * 1.35 - 3.1)
  const detail = billow(dx * 1.55, dy * 1.55)
  return env + (detail - 0.58) * 0.68
}

/** Pre-bakes one volumetric sunlit billow puff sprite onto an offscreen canvas. */
function bakePuffSprite(
  size: number,
  seed: number,
  depth: number,
  flatBase: boolean,
): HTMLCanvasElement {
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const ctx = off.getContext('2d')
  if (!ctx) return off
  const img = ctx.createImageData(size, size)
  const data = img.data

  // Crisp bright sunlit ivory cloud + Incantly light-sky-blue shadow (#99CDFC family)
  const cloudR = 255
  const cloudG = 254
  const cloudB = 252
  const skyR = 122 + depth * 32
  const skyG = 182 + depth * 26
  const skyB = 246 + depth * 8

  const litR = 255
  const litG = 255
  const litB = 255

  const shdR = cloudR * 0.72 * 0.52 + skyR * 0.48
  const shdG = cloudG * 0.75 * 0.52 + skyG * 0.48
  const shdB = cloudB * 0.80 * 0.52 + skyB * 0.48

  for (let py = 0; py < size; py += 1) {
    const ny = (py / (size - 1)) * 2 - 1 // -1 top .. +1 bottom
    for (let px = 0; px < size; px += 1) {
      const nx = (px / (size - 1)) * 2 - 1
      const d = puffDensity(nx, ny, seed, flatBase)
      if (d < 0.02) continue

      // Sample slightly upward toward the sun for realistic self-shadowing
      const dUp = puffDensity(nx - 0.05, ny - 0.24, seed, flatBase)
      const occl = clamp01((dUp - d) * 1.15 + d * 0.45 + Math.max(0, ny) * 0.32)

      const mixAmt = occl * 0.82
      let r = litR + (shdR - litR) * mixAmt
      let g = litG + (shdG - litG) * mixAmt
      let b = litB + (shdB - litB) * mixAmt

      // Silver lining along thin outer edges
      const rim = smoothstep(0.02, 0.14, d) * (1 - smoothstep(0.14, 0.4, d))
      r = Math.min(255, r + rim * 26)
      g = Math.min(255, g + rim * 25)
      b = Math.min(255, b + rim * 22)

      // Atmospheric perspective for far clouds
      const atm = depth * 0.35
      r = r + (skyR - r) * atm
      g = g + (skyG - g) * atm
      b = b + (skyB - b) * atm

      const alpha = smoothstep(0.02, 0.36, d) * (1 - depth * 0.22)
      const idx = (py * size + px) * 4
      data[idx] = r
      data[idx + 1] = g
      data[idx + 2] = b
      data[idx + 3] = Math.round(clamp01(alpha) * 255)
    }
  }

  ctx.putImageData(img, 0, 0)
  return off
}

// ---------------------------------------------------------------------------
// Cloud cluster definitions & physics state
// ---------------------------------------------------------------------------

type SubPuffSpec = {
  ox: number
  oy: number
  size: number
  spriteIndex: number
}

type CloudCluster = {
  x: number
  y: number
  speed: number
  depth: number
  phase: number
  puffs: SubPuffSpec[]
}

type PuffState = {
  dx: number
  dy: number
  vx: number
  vy: number
  scale: number
  vScale: number
  /** Temporary thinning (0..0.65) as the arrow opens a path through the cloud */
  partFade: number
}

type WakeParticle = {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  spriteIndex: number
  rot: number
  vRot: number
}

const CANVAS_W = 1280
const CANVAS_H = 720
const WAKE_POOL = 34

function buildCluster(
  x: number,
  y: number,
  scale: number,
  speed: number,
  depth: number,
  phase: number,
  seedOffset: number,
): CloudCluster {
  // 10 overlapping billow puffs forming a rich, natural dome-top cumulus cloud
  const layout: Array<[number, number, number]> = [
    [-115, 22, 118],
    [-68, 26, 132],
    [0, 28, 146],
    [70, 25, 130],
    [118, 22, 114],
    [-82, -10, 124],
    [-30, -28, 144],
    [28, -24, 138],
    [82, -8, 118],
    [-2, -48, 128],
  ]
  return {
    x,
    y,
    speed,
    depth,
    phase,
    puffs: layout.map(([ox, oy, sz], idx) => ({
      ox: ox * scale,
      oy: oy * scale,
      size: sz * scale,
      spriteIndex: (idx + seedOffset) % 6,
    })),
  }
}

const INITIAL_CLOUDS: CloudCluster[] = [
  // Far layer
  buildCluster(220, 125, 0.72, 7, 0.82, 0.4, 0),
  buildCluster(940, 160, 0.82, 9, 0.76, 2.2, 2),
  // Mid layer (main corridor where the arrow flies & parts clouds)
  buildCluster(340, 310, 1.08, 13, 0.4, 1.1, 1),
  buildCluster(960, 365, 1.02, 15, 0.35, 3.6, 3),
  // Near layer (big foreground cumulus)
  buildCluster(240, 545, 1.38, 19, 0.1, 4.9, 4),
  buildCluster(860, 600, 1.48, 21, 0.0, 5.7, 5),
]

/**
 * Interactive procedural volumetric cloud sky.
 *
 * - Renders onto a fixed-resolution 2D canvas (never mutates canvas.width /
 *   canvas.height on resize, so browser resizing NEVER blanks or blinks).
 * - Pre-bakes domain-warped cauliflower billow-noise puffs with sun
 *   self-shadowing and silver-lined rims.
 * - An autonomous gliding arrow flies through the clouds: when it hits a
 *   cloud, the cloud puffs billow outward perpendicular to the arrow, opening
 *   a clear path that swirls into fading wispy wake puffs behind it.
 */
export function InteractiveCloudSky({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    // Set internal buffer ONCE on mount — never reallocated during resize!
    canvas.width = CANVAS_W
    canvas.height = CANVAS_H

    // Pre-bake 6 near/mid + 6 far volumetric billow-puff sprites + 4 wispy wake sprites
    const nearSprites = [11.3, 27.9, 43.7, 59.1, 73.4, 91.8].map((seed, i) =>
      bakePuffSprite(128, seed, 0.12, i < 3),
    )
    const farSprites = [17.5, 33.2, 49.8, 65.4, 81.1, 97.6].map((seed) =>
      bakePuffSprite(96, seed, 0.78, true),
    )
    const wakeSprites = [5.1, 21.7, 38.4, 62.9].map((seed) =>
      bakePuffSprite(72, seed, 0.05, false),
    )

    // Pre-bake static sky + sun glow + faint horizon haze onto a background canvas
    const skyBg = document.createElement('canvas')
    skyBg.width = CANVAS_W
    skyBg.height = CANVAS_H
    const sctx = skyBg.getContext('2d')
    if (sctx) {
      const grad = sctx.createLinearGradient(0, 0, 0, CANVAS_H)
      grad.addColorStop(0, '#5AA5F8')
      grad.addColorStop(0.5, '#7EBCFA')
      grad.addColorStop(1, '#99CDFC')
      sctx.fillStyle = grad
      sctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

      // Airy light-blue horizon glow
      const haze = sctx.createLinearGradient(0, CANVAS_H * 0.65, 0, CANVAS_H)
      haze.addColorStop(0, 'rgba(184, 221, 253, 0)')
      haze.addColorStop(1, 'rgba(208, 234, 255, 0.45)')
      sctx.fillStyle = haze
      sctx.fillRect(0, CANVAS_H * 0.65, CANVAS_W, CANVAS_H * 0.35)

      // Warm upper-right sun glow
      const sun = sctx.createRadialGradient(
        CANVAS_W * 0.78,
        CANVAS_H * 0.08,
        10,
        CANVAS_W * 0.78,
        CANVAS_H * 0.08,
        CANVAS_W * 0.42,
      )
      sun.addColorStop(0, 'rgba(255, 247, 222, 0.42)')
      sun.addColorStop(0.45, 'rgba(255, 240, 200, 0.12)')
      sun.addColorStop(1, 'rgba(255, 240, 200, 0)')
      sctx.fillStyle = sun
      sctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const cloudX = INITIAL_CLOUDS.map((c) => c.x)
    const puffStates: PuffState[][] = INITIAL_CLOUDS.map((c) =>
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

    const wakes: WakeParticle[] = Array.from({ length: WAKE_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      size: 42,
      spriteIndex: 0,
      rot: 0,
      vRot: 0,
    }))
    let wakeIdx = 0
    let spawnCooldown = 0
    const trail: Array<{ x: number; y: number }> = []

    const arrowAt = (t: number) => {
      const x = CANVAS_W * 0.5 + Math.sin(t * 0.36) * (CANVAS_W * 0.44) + Math.sin(t * 0.14) * 55
      const y = CANVAS_H * 0.47 + Math.sin(t * 0.54 + 0.5) * (CANVAS_H * 0.28) + Math.cos(t * 0.22) * 34
      return { x, y }
    }

    const drawFrame = (now: number, dt: number, elapsed: number) => {
      ctx.drawImage(skyBg, 0, 0)

      // Autonomous gliding arrow heading
      const pos = arrowAt(elapsed)
      const next = arrowAt(elapsed + 0.04)
      const vx = next.x - pos.x
      const vy = next.y - pos.y
      const vLen = Math.hypot(vx, vy) || 1
      const dirX = vx / vLen
      const dirY = vy / vLen
      // Perpendicular normal to push clouds sideways and open a path!
      const perpX = -dirY
      const perpY = dirX
      const angle = Math.atan2(vy, vx)

      if (!reduceMotion) {
        trail.push({ x: pos.x, y: pos.y })
        if (trail.length > 26) trail.shift()
      }

      // 1. Update & draw clouds (far -> near)
      let insideCloud = false
      for (let ci = 0; ci < INITIAL_CLOUDS.length; ci += 1) {
        const cloud = INITIAL_CLOUDS[ci]!
        const sprites = cloud.depth > 0.65 ? farSprites : nearSprites
        if (!reduceMotion) {
          cloudX[ci] = cloudX[ci]! + cloud.speed * dt
          if (cloudX[ci]! > CANVAS_W + 280) cloudX[ci] = -280
        }
        const cy = cloud.y + (reduceMotion ? 0 : Math.sin(elapsed * 0.35 + cloud.phase) * 7)
        const states = puffStates[ci]!

        for (let pi = 0; pi < cloud.puffs.length; pi += 1) {
          const puff = cloud.puffs[pi]!
          const st = states[pi]!

          if (!reduceMotion) {
            const wx = cloudX[ci]! + puff.ox + st.dx
            const wy = cy + puff.oy + st.dy
            const rx = wx - pos.x
            const ry = wy - pos.y
            const dist = Math.hypot(rx, ry)
            const hitRadius = (135 + puff.size * 0.42) * (1 - cloud.depth * 0.35)

            if (dist < hitRadius) {
              insideCloud = true
              const intensity = Math.max(0, 1 - dist / hitRadius)
              const depthFactor = 1 - cloud.depth * 0.5

              // Determine which side of the arrow's path this puff sits on
              const side = rx * perpX + ry * perpY >= 0 ? 1 : -1
              // Strong lateral parting impulse + gentle forward wake drag
              const lateralPush = intensity * depthFactor * 540 * dt
              const radialX = dist > 1 ? rx / dist : perpX * side
              const radialY = dist > 1 ? ry / dist : perpY * side

              st.vx += (perpX * side * 0.72 + radialX * 0.28) * lateralPush + dirX * intensity * 70 * dt
              st.vy += (perpY * side * 0.72 + radialY * 0.28) * lateralPush + dirY * intensity * 70 * dt

              // Puff swells & thins slightly as the corridor opens
              st.vScale += intensity * depthFactor * 2.4 * dt
              st.partFade = Math.min(0.62, st.partFade + intensity * depthFactor * 2.6 * dt)
            } else {
              // Gradually heal back after the arrow passes through
              st.partFade = Math.max(0, st.partFade - 0.38 * dt)
            }

            // Soft buoyant spring back to rest silhouette
            const k = 7.5
            const damp = Math.exp(-3.1 * dt)
            st.vx = (st.vx - st.dx * k * dt) * damp
            st.vy = (st.vy - st.dy * k * dt) * damp
            st.dx += st.vx * dt
            st.dy += st.vy * dt

            st.vScale = (st.vScale - (st.scale - 1) * 10 * dt) * Math.exp(-3.6 * dt)
            st.scale = Math.max(0.86, Math.min(1.36, st.scale + st.vScale * dt))
          }

          const sprite = sprites[puff.spriteIndex % sprites.length]!
          const drawSize = puff.size * st.scale
          const drawX = cloudX[ci]! + puff.ox + st.dx - drawSize * 0.5
          const drawY = cy + puff.oy + st.dy - drawSize * 0.5
          const alpha = Math.max(0.18, (1 - cloud.depth * 0.18) * (1 - st.partFade))

          ctx.globalAlpha = alpha
          ctx.drawImage(sprite, drawX, drawY, drawSize, drawSize)
        }
      }

      // 2. Spawn textured vapor wake puffs when slicing through a cloud
      if (!reduceMotion) {
        spawnCooldown -= dt
        if (insideCloud && spawnCooldown <= 0) {
          spawnCooldown = 0.055
          for (const side of [-1, 1]) {
            const p = wakes[wakeIdx % WAKE_POOL]!
            wakeIdx += 1
            p.active = true
            p.x = pos.x + perpX * side * (10 + Math.random() * 14)
            p.y = pos.y + perpY * side * (10 + Math.random() * 14)
            p.vx = perpX * side * (22 + Math.random() * 28) - dirX * (14 + Math.random() * 18)
            p.vy = perpY * side * (22 + Math.random() * 28) - dirY * (14 + Math.random() * 18) - 8
            p.age = 0
            p.life = 1.25 + Math.random() * 0.75
            p.size = 38 + Math.random() * 34
            p.spriteIndex = Math.floor(Math.random() * wakeSprites.length)
            p.rot = Math.random() * Math.PI * 2
            p.vRot = (Math.random() - 0.5) * 0.7
          }
        }

        // Draw expanding & fading wake puffs
        for (let wi = 0; wi < WAKE_POOL; wi += 1) {
          const p = wakes[wi]!
          if (!p.active) continue
          p.age += dt
          if (p.age >= p.life) {
            p.active = false
            continue
          }
          const tNorm = p.age / p.life
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vx *= Math.exp(-1.4 * dt)
          p.vy *= Math.exp(-1.4 * dt)
          p.rot += p.vRot * dt

          const curSize = p.size * (0.65 + tNorm * 1.15)
          const alpha = Math.sin(tNorm * Math.PI) * (1 - tNorm * 0.35) * 0.68
          const sprite = wakeSprites[p.spriteIndex]!

          ctx.save()
          ctx.globalAlpha = Math.max(0, alpha)
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot)
          ctx.drawImage(sprite, -curSize * 0.5, -curSize * 0.5, curSize, curSize)
          ctx.restore()
        }

        // 3. Draw soft gliding flight ribbon behind the arrow
        if (trail.length > 2) {
          ctx.save()
          for (let i = 1; i < trail.length; i += 1) {
            const frac = i / trail.length
            ctx.beginPath()
            ctx.moveTo(trail[i - 1]!.x, trail[i - 1]!.y)
            ctx.lineTo(trail[i]!.x, trail[i]!.y)
            ctx.strokeStyle = `rgba(255, 255, 255, ${(frac * 0.34).toFixed(3)})`
            ctx.lineWidth = 1.2 + frac * 1.8
            ctx.lineCap = 'round'
            ctx.stroke()
          }
          ctx.restore()
        }

        // 4. Draw sleek white gliding arrow
        ctx.save()
        ctx.globalAlpha = 0.96
        ctx.translate(pos.x, pos.y)
        ctx.rotate(angle)
        ctx.shadowColor = 'rgba(20, 56, 104, 0.28)'
        ctx.shadowBlur = 10
        ctx.beginPath()
        ctx.moveTo(16, 0)
        ctx.lineTo(-12, -10)
        ctx.lineTo(-6, 0)
        ctx.lineTo(-12, 10)
        ctx.closePath()
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.strokeStyle = 'rgba(46, 108, 176, 0.35)'
        ctx.lineWidth = 1.2
        ctx.stroke()
        ctx.restore()
      }

      ctx.globalAlpha = 1
      void now
    }

    // Draw initial frame immediately
    const start = performance.now()
    drawFrame(start, 0.016, 0)
    if (reduceMotion) return

    let raf = 0
    let last = start
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      drawFrame(now, dt, (now - start) / 1000)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div aria-hidden="true" className={`pointer-events-none select-none overflow-hidden ${className}`}>
      <canvas ref={canvasRef} className="h-full w-full object-cover" />
    </div>
  )
}
