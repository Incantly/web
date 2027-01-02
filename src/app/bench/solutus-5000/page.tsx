'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createApp, type MountedApp } from '@incantly/sdk'
import { getFigureScheduler, type FigureSchedulerStats } from '@/lib/document-editor/figureScheduler'

const TOTAL_FIGURES = 5000
const ITEM_HEIGHT = 280
const OVERSCAN = 3

const SCRIPTS = [
  '@clock 0..6.28\nO = (0, 0)\nA = (2*cos(t), 2*sin(t))\nB = (2*cos(t) + 0.8*cos(-3*t), 2*sin(t) + 0.8*sin(-3*t))\nc1 = Circle(O, 2) with color = #2563eb\nc2 = Circle(A, 0.8) with color = #ef4444\nseg1 = Segment(O, A) with color = #2563eb\nseg2 = Segment(A, B) with color = #ef4444',
  '@clock 0..6.28\nf(x) = sin(x + t) with color = #2563eb\ng(x) = 0.6*cos(2*x - t) with color = #8b5cf6',
  '@clock 0..6.28\nO = (0, 0)\nP1 = (2*cos(t), 2*sin(t))\nP2 = (2*cos(t + 2.094), 2*sin(t + 2.094))\nP3 = (2*cos(t + 4.188), 2*sin(t + 4.188))\ntri = Polygon(P1, P2, P3) with color = #3b82f6, opacity = 0.2',
  'f(x) = 0.25*x^2 - 2 with color = #10b981\ng(x) = -0.25*x^2 + 2 with color = #f59e0b',
]

function BenchFigureRow({ index }: { index: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)
  const mountedRef = useRef(false)
  const pausedRef = useRef(false)
  const [isMounted, setIsMounted] = useState(false)
  const [snapshot, setSnapshot] = useState<string | null>(null)
  const script = SCRIPTS[index % SCRIPTS.length]

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const scheduler = getFigureScheduler()
    return scheduler.register({
      id: `bench-${index}`,
      element: el,
      isMounted: () => mountedRef.current,
      mount: () => {
        mountedRef.current = true
        setIsMounted(true)
      },
      evict: () => {
        const canvas = el.querySelector('canvas')
        if (canvas) {
          try {
            const url = canvas.toDataURL('image/webp', 0.8)
            if (url && url.length > 64) setSnapshot(url)
          } catch {}
        }
        appRef.current?.destroy()
        appRef.current = null
        el.replaceChildren()
        mountedRef.current = false
        setIsMounted(false)
      },
      setVisible: (visible) => {
        const app = appRef.current
        if (!app) return
        if (!visible && app.clock.playing) {
          pausedRef.current = true
          app.clock.pause()
        } else if (visible && pausedRef.current) {
          pausedRef.current = false
          app.clock.play()
        }
      },
    })
  }, [index])

  useEffect(() => {
    if (!isMounted) return
    const el = hostRef.current
    if (!el) return
    let cancelled = false
    let mounted: MountedApp | null = null
    void createApp({
      container: el,
      mode: index % 2 === 0 ? 'figure' : 'graphing',
      size: { width: 'fill', height: 220 },
      ui: {
        fileFeatures: false,
        menu: false,
        undoRedo: false,
        resetButton: false,
        zoomButtons: false,
        clockBar: true,
        autoplay: true,
        loop: true,
        dragPoints: false,
        panAndZoom: false,
        borderColor: 'none',
        axes: index % 2 !== 0,
        grid: index % 2 !== 0,
      },
    }).then((app) => {
      if (cancelled) {
        app.destroy()
        return
      }
      mounted = app
      appRef.current = app
      app.run(script)
      if (/^\s*@clock\b/m.test(script)) app.clock.setSpeed(0.5)
      app.screen.paint()
    })
    return () => {
      cancelled = true
      mounted?.destroy()
      if (mounted && appRef.current === mounted) appRef.current = null
    }
  }, [isMounted, index, script])

  return (
    <div
      style={{ height: ITEM_HEIGHT, contain: 'layout style' }}
      className="px-4 py-2"
    >
      <div className="mb-1 flex items-center justify-between text-xs text-neutral-400">
        <span>Figure #{index + 1} / {TOTAL_FIGURES.toLocaleString()}</span>
        <span className={isMounted ? 'text-emerald-400' : 'text-neutral-500'}>
          {isMounted ? '● LIVE' : snapshot ? '◐ SNAPSHOT' : '○ VIRTUAL'}
        </span>
      </div>
      <div className="relative h-[220px] overflow-hidden rounded-xl border border-white/10 bg-white">
        <div ref={hostRef} className="size-full" />
        {!isMounted && snapshot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={snapshot} alt="" className="pointer-events-none absolute inset-0 size-full object-contain" />
        ) : null}
      </div>
    </div>
  )
}

export default function Solutus5000BenchPage() {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(800)
  const [stats, setStats] = useState<FigureSchedulerStats>({
    registered: 0,
    inView: 0,
    mounted: 0,
    peakMounted: 0,
    evictions: 0,
    maxMounted: 6,
  })
  const [fps, setFps] = useState(60)
  const [heapMb, setHeapMb] = useState<number | null>(null)

  useEffect(() => {
    const updateHeight = () => setViewportHeight(window.innerHeight || 800)
    updateHeight()
    window.addEventListener('resize', updateHeight)

    let frames = 0
    let lastSample = performance.now()
    let rafId = 0
    const tick = (now: number) => {
      frames += 1
      if (now - lastSample >= 400) {
        setFps(Math.round((frames * 1000) / (now - lastSample)))
        frames = 0
        lastSample = now
        setStats(getFigureScheduler().getStats())
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
        if (mem) setHeapMb(Math.round(mem.usedJSHeapSize / 1048576))
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', updateHeight)
    }
  }, [])

  const visibleIndices = useMemo(() => {
    const start = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - OVERSCAN)
    const end = Math.min(TOTAL_FIGURES - 1, Math.ceil((scrollTop + viewportHeight) / ITEM_HEIGHT) + OVERSCAN)
    const out: number[] = []
    for (let i = start; i <= end; i += 1) out.push(i)
    return { start, out }
  }, [scrollTop, viewportHeight])

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0e1015] text-white">
      {/* Live FPS + Memory + Virtualization HUD */}
      <div
        data-bench-hud="true"
        className="fixed right-4 top-4 z-50 w-72 rounded-2xl border border-white/15 bg-[#0b0f19]/92 p-3.5 font-mono text-xs shadow-2xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <span className="font-semibold text-blue-300">SOLUTUS 5,000-FIGURE BENCH</span>
          <span
            data-fps-value="true"
            className={`rounded-md px-2 py-0.5 text-sm font-bold ${
              fps >= 50 ? 'bg-emerald-500/20 text-emerald-300' : fps >= 30 ? 'bg-amber-500/20 text-amber-300' : 'bg-red-500/20 text-red-300'
            }`}
          >
            {fps} FPS
          </span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-y-1 text-[11px] text-neutral-300">
          <span>Total Figures:</span>
          <span className="text-right font-semibold text-white">{TOTAL_FIGURES.toLocaleString()}</span>
          <span>Live Mounted:</span>
          <span className="text-right font-semibold text-emerald-300">{stats.mounted} / {stats.maxMounted} cap</span>
          <span>Peak Mounted:</span>
          <span className="text-right font-semibold text-blue-300">{stats.peakMounted}</span>
          <span>Evicted to IMG:</span>
          <span className="text-right font-semibold text-purple-300">{stats.evictions}</span>
          <span>JS Heap RAM:</span>
          <span className="text-right font-semibold text-amber-300">{heapMb !== null ? `${heapMb} MB` : 'n/a'}</span>
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-bench-scroller="true"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="h-full overflow-y-auto"
      >
        <div style={{ height: TOTAL_FIGURES * ITEM_HEIGHT, position: 'relative' }} className="mx-auto max-w-3xl">
          <div style={{ transform: `translateY(${visibleIndices.start * ITEM_HEIGHT}px)` }}>
            {visibleIndices.out.map((idx) => (
              <BenchFigureRow key={idx} index={idx} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
