'use client'

import { useEffect, useRef } from 'react'
import { heroArrowState } from './heroArrowState'

type BluePoof = {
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

const POOF_POOL = 22
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const span = edge1 - edge0
  if (Math.abs(span) < 1e-4) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / span)
  return t * t * (3 - 2 * t)
}

/**
 * Page-wide scroll-driven blue arrow & blue cartoon cloud puffs that continue the Hero arrow
 * seamlessly down the page behind all text and cards:
 * - Emerges below the Hero as an Incantly-blue arrow with light-blue cartoon wake puffs.
 * - Glides deliberately downward behind `#product` and `#how-it-works`.
 * - Tucks cleanly to the right edge while passing `#learners` ("Built for how you think").
 * - Swoops back out into the center behind `#ways-to-explore` ("Notes that go further").
 * - Glides behind "Your ideas deserve a place to grow." and fades away before the footer.
 */
export function ScrollArrowOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let vw = Math.max(1, canvas.clientWidth || window.innerWidth)
    let vh = Math.max(1, canvas.clientHeight || window.innerHeight)
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5)

    const layout = {
      heroBottom: vh,
      hasHero: false,
      learnersTop: 0,
      learnersBottom: 0,
      hasLearners: false,
      featuresTop: 0,
      featuresBottom: 0,
      hasFeatures: false,
      closerTop: 0,
      hasCloser: false,
    }

    const measureLayout = () => {
      const syNow = Math.max(0, window.scrollY)
      const heroEl = document.querySelector<HTMLElement>('[aria-labelledby="hero-heading"]')
      const learnersEl = document.getElementById('learners')
      const featuresEl = document.getElementById('ways-to-explore')
      const closerBandEl = document.querySelector<HTMLElement>('[aria-labelledby="closer-band-heading"]')

      if (heroEl) {
        layout.heroBottom = heroEl.getBoundingClientRect().bottom + syNow
        layout.hasHero = true
      } else {
        layout.hasHero = false
      }
      if (learnersEl) {
        const r = learnersEl.getBoundingClientRect()
        layout.learnersTop = r.top + syNow
        layout.learnersBottom = r.bottom + syNow
        layout.hasLearners = true
      } else {
        layout.hasLearners = false
      }
      if (featuresEl) {
        const r = featuresEl.getBoundingClientRect()
        layout.featuresTop = r.top + syNow
        layout.featuresBottom = r.bottom + syNow
        layout.hasFeatures = true
      } else {
        layout.hasFeatures = false
      }
      if (closerBandEl) {
        layout.closerTop = closerBandEl.getBoundingClientRect().top + syNow
        layout.hasCloser = true
      } else {
        layout.hasCloser = false
      }
    }

    const syncSize = (force = false) => {
      const nextVw = Math.max(1, canvas.clientWidth || window.innerWidth)
      const nextVh = Math.max(1, canvas.clientHeight || window.innerHeight)
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.5)
      // Ignore small height-only resizes caused by mobile browser URL bars hiding/showing mid-scroll
      if (!force && nextVw === vw && Math.abs(nextVh - vh) < 140 && nextDpr === dpr) {
        return
      }
      vw = nextVw
      vh = nextVh
      dpr = nextDpr
      canvas.width = Math.max(1, Math.floor(vw * dpr))
      canvas.height = Math.max(1, Math.floor(vh * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      measureLayout()
    }
    syncSize(true)

    const onResize = () => syncSize(false)
    window.addEventListener('resize', onResize, { passive: true })

    let layoutRaf = 0
    const scheduleMeasure = () => {
      if (layoutRaf) return
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = 0
        measureLayout()
      })
    }
    const bodyObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null
    bodyObserver?.observe(document.body)

    const poofs: BluePoof[] = Array.from({ length: POOF_POOL }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      r: 12,
      rot: 0,
      vRot: 0,
    }))
    let poofIdx = 0
    let poofSide = 1
    let poofCooldown = 0
    const trail: Array<{ x: number; y: number }> = []

    let smoothSy = Math.max(0, window.scrollY)
    let x = vw * 0.5
    let y = vh * 0.35
    let angle = Math.PI / 2
    let scrollVelocity = 0

    const drawBluePoof = (p: BluePoof, tNorm: number, masterAlpha: number) => {
      const env = tNorm < 0.22 ? tNorm / 0.22 : Math.max(0, 1 - (tNorm - 0.22) / 0.78)
      const r = p.r * (0.28 + env * 0.92)
      if (r < 2 || masterAlpha <= 0.01) return

      const lobes = [
        { ox: -r * 0.44, oy: r * 0.14, rr: r * 0.6 },
        { ox: r * 0.44, oy: r * 0.14, rr: r * 0.56 },
        { ox: 0, oy: -r * 0.22, rr: r * 0.7 },
      ]

      ctx.save()
      ctx.globalAlpha = masterAlpha * 0.85
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)

      // Deeper sky-blue cel underside
      ctx.fillStyle = '#7ABDFC'
      for (const l of lobes) {
        ctx.beginPath()
        ctx.arc(l.ox, l.oy + l.rr * 0.15, l.rr, 0, Math.PI * 2)
        ctx.fill()
      }
      // Soft light-blue cartoon puff body
      ctx.fillStyle = '#B8DCFE'
      for (const l of lobes) {
        ctx.beginPath()
        ctx.arc(l.ox, l.oy - l.rr * 0.03, l.rr * 0.93, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }

    let raf = 0
    let last = performance.now()
    let hasPainted = false

    const wake = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }

    const tick = (now: number) => {
      raf = 0
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now

      const rawSy = Math.max(0, window.scrollY)
      const prevSmoothSy = smoothSy
      smoothSy += (rawSy - smoothSy) * (1 - Math.exp(-14 * dt))
      if (Math.abs(rawSy - smoothSy) < 0.15) smoothSy = rawSy
      const smoothDy = smoothSy - prevSmoothSy
      const instVel = smoothDy / dt
      scrollVelocity += (instVel - scrollVelocity) * (1 - Math.exp(-6 * dt))

      const heroBottom = layout.hasHero ? layout.heroBottom - smoothSy : Math.max(0, vh - smoothSy)

      // Visibility: fade in right as the visitor starts scrolling past the Hero top
      const enterAlpha = smoothstep(24, 160, smoothSy)

      // Fade out smoothly as the arrow glides behind "Your ideas deserve a place to grow."
      let exitAlpha = 1
      if (layout.hasCloser) {
        const closerTop = layout.closerTop - smoothSy
        // Fade cleanly to 0 as the closer band enters the middle of the viewport (works on both tall mobile & desktop)
        exitAlpha = 1 - smoothstep(vh * 0.92, vh * 0.45, closerTop)
      }

      const masterAlpha = enterAlpha * exitAlpha

      if (masterAlpha <= 0.005) {
        if (hasPainted) {
          ctx.clearRect(0, 0, vw, vh)
          hasPainted = false
        }
        // Keep internal position synced to Hero arrow X while at the top, and sleep until scroll
        x = vw * heroArrowState.normX
        y = Math.max(vh * 0.3, heroBottom)
        trail.length = 0
        if (Math.abs(rawSy - smoothSy) >= 0.15) {
          raf = requestAnimationFrame(tick)
        }
        return
      }

      ctx.clearRect(0, 0, vw, vh)
      hasPainted = true

      // Fly completely off-screen to the right BEFORE `#learners` ("Built for how you think")
      // arrives, stay out of view through the section, then swoop back in from the right
      // just as we enter `#ways-to-explore` ("One notebook...").
      let tuckRight = 0
      if (layout.hasLearners) {
        const lrTop = layout.learnersTop - smoothSy
        const lrBottom = layout.learnersBottom - smoothSy
        const enterLearners = smoothstep(vh * 1.15, vh * 0.55, lrTop)
        const stillInLearners = 1 - smoothstep(vh * 0.85, vh * 0.35, lrBottom)
        tuckRight = enterLearners * stillInLearners
      }

      // Extra lively center weave when passing `#ways-to-explore` ("Notes that go further")
      let inFeatures = 0
      if (layout.hasFeatures) {
        const frTop = layout.featuresTop - smoothSy
        const frBottom = layout.featuresBottom - smoothSy
        const enterF = smoothstep(vh * 0.9, vh * 0.3, frTop)
        const stillInF = 1 - smoothstep(vh * 0.85, vh * 0.25, frBottom)
        inFeatures = enterF * stillInF
      }

      // Deliberate downward S-curve flight path tied directly to smoothed scroll position
      const handoffMix = smoothstep(24, 280, smoothSy)
      const startX = vw * heroArrowState.normX
      const compact = vw < 640
      const waveAmp = vw * ((compact ? 0.08 : 0.11) + inFeatures * (compact ? 0.06 : 0.09))
      const centerWeaveX = vw * 0.5 + Math.sin(smoothSy * 0.0028) * waveAmp
      const baseX = startX * (1 - handoffMix) + centerWeaveX * handoffMix
      const tuckedX = vw + 90
      const targetX = baseX * (1 - tuckRight) + tuckedX * tuckRight

      // Vertical position stays gracefully in the upper-middle of the viewport, emerging right out of the Hero bottom
      const cruiseY = vh * (0.42 + Math.sin(smoothSy * 0.0018) * 0.055)
      const targetY = Math.max(heroBottom + 18, cruiseY)

      // Smoothly chase target position
      const follow = 1 - Math.exp(-7.5 * dt)
      const prevX = x
      const prevY = y
      x += (targetX - x) * follow
      y += (targetY - y) * follow

      // Compute smooth flight heading (damped so mobile touch momentum never causes rotation jitter)
      const vx = (x - prevX) / dt
      const vyVisual = (y - prevY) / dt + Math.max(-420, Math.min(420, scrollVelocity * 0.38)) + 125
      const targetAngle = Math.atan2(vyVisual, vx)
      let diff = targetAngle - angle
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      angle += diff * (1 - Math.exp(-7.5 * dt))

      // Record breeze trail points (shifted smoothly with smoothed scroll so trail never jitters on touch)
      for (const pt of trail) {
        pt.y -= smoothDy * 0.55
      }
      trail.push({ x, y })
      if (trail.length > 22) trail.shift()

      // Spawn crisp light-blue cartoon puffs behind the arrow as it moves (paused while off-screen)
      poofCooldown -= dt
      const movingFast = Math.abs(smoothDy) > 1.2 || Math.hypot(x - prevX, y - prevY) > 0.8
      if (tuckRight < 0.92 && movingFast && poofCooldown <= 0) {
        poofCooldown = 0.14
        poofSide = -poofSide
        const dirX = Math.cos(angle)
        const dirY = Math.sin(angle)
        const perpX = -dirY
        const perpY = dirX

        const p = poofs[poofIdx % POOF_POOL]!
        poofIdx += 1
        p.active = true
        p.x = x - dirX * 14 + perpX * poofSide * (8 + Math.random() * 7)
        p.y = y - dirY * 14 + perpY * poofSide * (8 + Math.random() * 7)
        p.vx = perpX * poofSide * (18 + Math.random() * 14) - dirX * 22
        p.vy = perpY * poofSide * (18 + Math.random() * 14) - dirY * 22
        p.age = 0
        p.life = 0.9 + Math.random() * 0.35
        p.r = 10 + Math.random() * 6
        p.rot = Math.random() * Math.PI * 2
        p.vRot = (Math.random() - 0.5) * 1.2
      }

      // 1. Update & draw blue cartoon wake puffs
      let hasActivePoofs = false
      for (let i = 0; i < POOF_POOL; i += 1) {
        const p = poofs[i]!
        if (!p.active) continue
        p.age += dt
        if (p.age >= p.life) {
          p.active = false
          continue
        }
        hasActivePoofs = true
        p.x += p.vx * dt
        p.y += p.vy * dt - smoothDy * 0.45
        p.vx *= Math.exp(-2 * dt)
        p.vy *= Math.exp(-2 * dt)
        p.rot += p.vRot * dt
        drawBluePoof(p, p.age / p.life, masterAlpha)
      }

      // 2. Soft blue dashed flight trail
      if (trail.length > 2) {
        ctx.save()
        ctx.globalAlpha = masterAlpha * 0.42
        ctx.beginPath()
        for (let i = 0; i < trail.length; i += 1) {
          const pt = trail[i]!
          if (i === 0) ctx.moveTo(pt.x, pt.y)
          else ctx.lineTo(pt.x, pt.y)
        }
        ctx.strokeStyle = '#60A5FA'
        ctx.lineWidth = 2.4
        ctx.lineCap = 'round'
        ctx.setLineDash([7, 9])
        ctx.stroke()
        ctx.restore()
      }

      // 3. Incantly-blue paper arrow
      ctx.save()
      ctx.globalAlpha = masterAlpha
      ctx.translate(x, y)
      ctx.rotate(angle)
      ctx.beginPath()
      ctx.moveTo(19, 0)
      ctx.lineTo(-14, -11.5)
      ctx.lineTo(-6.5, 0)
      ctx.lineTo(-14, 11.5)
      ctx.closePath()
      ctx.fillStyle = '#2B62D9'
      ctx.fill()
      ctx.restore()

      const stillMoving =
        hasActivePoofs ||
        Math.abs(rawSy - smoothSy) >= 0.25 ||
        Math.abs(scrollVelocity) > 4 ||
        Math.hypot(targetX - x, targetY - y) > 0.35
      if (stillMoving) {
        raf = requestAnimationFrame(tick)
      }
    }

    window.addEventListener('scroll', wake, { passive: true })
    wake()
    return () => {
      cancelAnimationFrame(raf)
      if (layoutRaf) cancelAnimationFrame(layoutRaf)
      bodyObserver?.disconnect()
      window.removeEventListener('scroll', wake)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[1] h-[100lvh] w-full"
    />
  )
}
