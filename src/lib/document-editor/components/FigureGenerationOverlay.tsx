'use client'

import { useEffect, useRef, useState } from 'react'

const DOT_GAP = 10
const TWO_PI = Math.PI * 2
const HOLD_MS = 1000
const REVEAL_MS = 750

interface FigureGenerationOverlayProps {
  visible: boolean
  label?: string
}

/**
 * Full-cover dotted particle generation overlay inspired by beui.dev/components/agents/image-generation,
 * rendered in an Incantly bluish-white palette (electric blue + ice blue + white) with pointer-reactive
 * wave pulses and a slow 750ms fade-out reveal when generation completes.
 */
export function FigureGenerationOverlay({ visible, label = 'Rendering figure…' }: FigureGenerationOverlayProps) {
  const [mounted, setMounted] = useState(visible)
  const [fadingOut, setFadingOut] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({ x: -1, y: -1, active: false })

  useEffect(() => {
    if (visible) {
      setMounted(true)
      setFadingOut(false)
      return
    }
    if (!mounted) return
    let fadeTimer: number | undefined
    const holdTimer = window.setTimeout(() => {
      setFadingOut(true)
      fadeTimer = window.setTimeout(() => {
        setMounted(false)
        setFadingOut(false)
      }, REVEAL_MS)
    }, HOLD_MS)
    return () => {
      window.clearTimeout(holdTimer)
      if (fadeTimer !== undefined) window.clearTimeout(fadeTimer)
    }
  }, [visible, mounted])

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    let rafId: number | null = null

    const resize = () => {
      const rect = container.getBoundingClientRect()
      width = Math.max(1, Math.floor(rect.width))
      height = Math.max(1, Math.floor(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const isDark = () => document.documentElement.dataset.workspaceTheme === 'dark'

    const draw = (now: number) => {
      const t = reducedMotion ? 0 : now * 0.0022
      ctx.clearRect(0, 0, width, height)

      const dark = isDark()
      const cols = Math.ceil(width / DOT_GAP)
      const rows = Math.ceil(height / DOT_GAP)
      const ptr = pointerRef.current

      for (let r = 0; r <= rows; r += 1) {
        const y = r * DOT_GAP + DOT_GAP * 0.5
        for (let c = 0; c <= cols; c += 1) {
          const x = c * DOT_GAP + DOT_GAP * 0.5

          // Organic traveling diagonal wave + secondary interference for beUI-style dither field
          const wave1 = Math.sin(c * 0.28 + r * 0.18 - t * 1.45)
          const wave2 = Math.cos(c * 0.14 - r * 0.32 + t * 0.95)
          const hash = Math.sin(c * 12.9898 + r * 78.233) * 43758.5453
          const grain = hash - Math.floor(hash)
          let energy = (wave1 * 0.45 + wave2 * 0.35 + (grain - 0.5) * 0.4 + 1) * 0.5

          // Pointer-reactive soft cluster boost
          if (ptr.active) {
            const dx = x - ptr.x
            const dy = y - ptr.y
            const dist = Math.hypot(dx, dy)
            if (dist < 110) {
              energy = Math.min(1, energy + (1 - dist / 110) * 0.55)
            }
          }

          const radius = 1.15 + energy * 1.55
          const alpha = dark ? 0.18 + energy * 0.78 : 0.22 + energy * 0.72

          // Mix crisp white and Incantly blues (#3b82f6 / #60a5fa / #93c5fd / #ffffff)
          if (energy > 0.72) {
            ctx.fillStyle = dark
              ? `rgba(255, 255, 255, ${alpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${Math.min(0.95, alpha + 0.1).toFixed(3)})`
          } else if (energy > 0.45) {
            ctx.fillStyle = dark
              ? `rgba(96, 165, 250, ${alpha.toFixed(3)})`
              : `rgba(59, 130, 246, ${alpha.toFixed(3)})`
          } else {
            ctx.fillStyle = dark
              ? `rgba(59, 130, 246, ${(alpha * 0.72).toFixed(3)})`
              : `rgba(147, 197, 253, ${(alpha * 0.9).toFixed(3)})`
          }

          ctx.beginPath()
          ctx.arc(x, y, radius, 0, TWO_PI)
          ctx.fill()
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw)
      }
    }

    rafId = window.requestAnimationFrame(draw)
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [mounted])

  if (!mounted) return null

  return (
    <div
      ref={containerRef}
      role="status"
      aria-live="polite"
      data-figure-gen-overlay="true"
      data-fading={fadingOut ? 'true' : undefined}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        pointerRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top, active: true }
      }}
      onPointerLeave={() => {
        pointerRef.current.active = false
      }}
      style={{
        opacity: fadingOut ? 0 : 1,
        transition: `opacity ${REVEAL_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
      className={`absolute inset-0 z-30 flex items-center justify-center overflow-hidden rounded-[inherit] bg-gradient-to-br from-[#eff6ff]/95 via-[#dbeafe]/92 to-[#bfdbfe]/90 backdrop-blur-md dark:from-[#0b1224]/94 dark:via-[#111e3d]/92 dark:to-[#172554]/90 ${
        fadingOut ? 'pointer-events-none' : ''
      }`}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0" />
      <span className="relative z-10 inline-flex items-center gap-2 rounded-full border border-[#93c5fd]/50 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#1e3a8a] shadow-lg backdrop-blur-md dark:border-[#60a5fa]/35 dark:bg-[#0f172a]/85 dark:text-[#e0f2fe]">
        <span className="grid grid-cols-2 gap-0.5" aria-hidden="true">
          <span className="size-1.5 animate-pulse rounded-full bg-[#3b82f6]" />
          <span className="size-1.5 animate-pulse rounded-full bg-white [animation-delay:150ms] dark:bg-[#93c5fd]" />
          <span className="size-1.5 animate-pulse rounded-full bg-[#60a5fa] [animation-delay:300ms]" />
          <span className="size-1.5 animate-pulse rounded-full bg-[#2563eb] [animation-delay:450ms]" />
        </span>
        {label}
      </span>
    </div>
  )
}
