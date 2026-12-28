'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Incantly, createIncantly, defineFeeling, type FeelingName } from 'incantly-mascot'
import {
  buildMascotColours,
  getMascotStops,
  mascotColourKey,
  mascotLookProp,
  useMascotCustomization,
} from '@/hooks/use-mascot-customization'

const ASSISTANT_MASCOT_COLOURS = {
  feelings: {
    warm: ['#56A8FF', '#8CD0FF', '#D6EEFF'],
    curious: ['#38C6F8', '#7ADFFF', '#CCF2FF'],
    playful: ['#45A6FF', '#84D2FF', '#D8F1FF'],
    delighted: ['#68ADFF', '#9CD0FF', '#E4F3FF'],
    calm: ['#5DAEFF', '#96D2FF', '#DCF0FF'],
    sleepy: ['#6B9EFF', '#A2C2FF', '#DCE8FF'],
  },
} as const

let asleepFeelingReady = false
let ASLEEP_FEELING: FeelingName = 'sleepy'
let hasWavedInSidebar = false

function ensureAsleepFeeling() {
  if (asleepFeelingReady) return
  asleepFeelingReady = true
  // Peaceful sleeping expression: closed eyelids, gentle downward nod, soft sky-blue palette
  ASLEEP_FEELING = defineFeeling(
    'note-assistant-asleep',
    {
      head: ['#6B9EFF', '#A2C2FF', '#DCE8FF'],
      body: ['#DCE8FF', '#A2C2FF', '#6B9EFF'],
      eyeWide: 1.05,
      eyeTall: 0.22,
      eyeTilt: -10,
      eyeSize: 0.95,
      lidTop: -0.22,
      lidBottom: 0.14,
      nod: 0.12,
      roll: 0.06,
      lean: -0.02,
      bounce: 0.08,
      glow: 0.25,
    },
    { pleasure: 0.48, arousal: -0.78, dominance: -0.1 },
    'sleepy',
  )
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Checks whether a mounted `<Incantly>` canvas actually rendered (via shared offscreen WebGL blit or direct WebGL context). */
export function hasLiveWebGLContext(container: HTMLElement | null): boolean {
  const canvas = container?.querySelector('canvas')
  if (!canvas) return false
  try {
    // v0.4.0 renders via a shared offscreen WebGL context and blits to a 2D canvas after sizing it.
    if (canvas.width > 0 && canvas.height > 0 && canvas.getContext('2d')) {
      return true
    }
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    return Boolean(gl && !gl.isContextLost())
  } catch {
    return false
  }
}

/** Lightweight crisp vector mascot head for compact icon-only controls (e.g. selection bubble toolbar). */
export function MascotHeadGlyph({ className = 'size-5' }: { className?: string }) {
  const { config } = useMascotCustomization()
  const stops = getMascotStops(config)
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="incantly-mascot-glyph-grad" x1="25%" y1="10%" x2="75%" y2="95%">
          <stop offset="0%" stopColor={stops[0]} />
          <stop offset="52%" stopColor={stops[1]} />
          <stop offset="100%" stopColor={stops[2]} />
        </linearGradient>
      </defs>
      <rect x="20" y="24" width="120" height="112" rx="56" fill="url(#incantly-mascot-glyph-grad)" />
      <rect x="49" y="70" width="16" height="8" rx="4" fill="#FFFFFF" />
      <rect x="95" y="70" width="16" height="8" rx="4" fill="#FFFFFF" />
      <path
        d="M 60 95 Q 80 110 100 95"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Top-bar mascot head button in a note, board, or Home dashboard:
 * - Sleeps peacefully with closed eyes while closed.
 * - Occasionally wakes up, shakes playfully, smiles, and drifts back to sleep.
 * - Reflects the user's live mascot customization (shape, style, colors, spikiness).
 */
export function AssistantMascotButton({
  open,
  onClick,
  label,
}: {
  open: boolean
  onClick: () => void
  label?: string
}) {
  const { config } = useMascotCustomization()
  const colourKey = mascotColourKey(config)
  const stops = getMascotStops(config)
  const store = useMemo(() => {
    ensureAsleepFeeling()
    return createIncantly({
      head: config.head,
      body: config.body,
      restingMood: ASLEEP_FEELING,
      spikiness: config.spikiness,
      followPointer: false,
      colours: buildMascotColours(config),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial config only; live updates happen via effects below
  }, [])

  useEffect(() => {
    store.setColours(buildMascotColours(config))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colourKey tracks palette + customColor
  }, [store, colourKey])

  useEffect(() => {
    store.character({ head: config.head, body: config.body })
  }, [store, config.head, config.body])

  useEffect(() => {
    store.setSpikiness(config.spikiness)
  }, [store, config.spikiness])
  const [canvasReady, setCanvasReady] = useState(false)
  const [sleeping, setSleeping] = useState(true)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const wasOpenRef = useRef(open)
  const hoveredRef = useRef(false)

  const playShake = useCallback(() => {
    if (prefersReducedMotion()) return
    wrapperRef.current?.animate(
      [
        { transform: 'rotate(0deg) scale(1)' },
        { transform: 'rotate(-11deg) scale(1.08)', offset: 0.22 },
        { transform: 'rotate(11deg) scale(1.1)', offset: 0.45 },
        { transform: 'rotate(-7deg) scale(1.06)', offset: 0.68 },
        { transform: 'rotate(4deg) scale(1.02)', offset: 0.84 },
        { transform: 'rotate(0deg) scale(1)' },
      ],
      { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [])

  // Detect first live WebGL frame for instant SVG -> WebGL handoff; stay on SVG if WebGL is blocked (e.g. Brave Strict Shields).
  // Unmounts WebGL while `open` is true so only one WebGL mascot context runs at a time (prevents Brave/SwiftShader lag).
  useEffect(() => {
    if (open) {
      setCanvasReady(false)
      return
    }
    let cancelled = false
    let raf2 = 0
    let boundCanvas: HTMLCanvasElement | null = null
    const onContextLost = () => setCanvasReady(false)
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return
        if (hasLiveWebGLContext(wrapperRef.current)) {
          setCanvasReady(true)
          boundCanvas = wrapperRef.current?.querySelector('canvas') ?? null
          boundCanvas?.addEventListener('webglcontextlost', onContextLost)
        }
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      boundCanvas?.removeEventListener('webglcontextlost', onContextLost)
    }
  }, [open])

  // Periodic wake-up while sleeping in the top bar: wake, shake, smile, then drift back to sleep
  useEffect(() => {
    if (open) return
    let wakeTimer = 0
    let sleepTimer = 0
    let cancelled = false

    const scheduleWake = () => {
      const delay = 9500 + Math.random() * 6500
      wakeTimer = window.setTimeout(() => {
        if (cancelled) return
        if (!hoveredRef.current) {
          setSleeping(false)
          store.feel('delighted', { over: 0.28, hold: 2.3 })
          playShake()
          sleepTimer = window.setTimeout(() => {
            if (!cancelled && !hoveredRef.current) setSleeping(true)
          }, 2600)
        }
        scheduleWake()
      }, delay)
    }

    scheduleWake()
    return () => {
      cancelled = true
      window.clearTimeout(wakeTimer)
      window.clearTimeout(sleepTimer)
    }
  }, [open, playShake, store])

  // When the sidebar closes, expand back into the top bar with a quick smile + shake, then fall asleep
  useEffect(() => {
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = open
    if (!wasOpen || open) return

    let sleepTimer = 0
    const frame = requestAnimationFrame(() => {
      setSleeping(false)
      store.feel('delighted', { over: 0.22, hold: 1.5 })
      playShake()
      sleepTimer = window.setTimeout(() => {
        if (!hoveredRef.current) setSleeping(true)
      }, 1750)
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(sleepTimer)
    }
  }, [open, playShake, store])

  return (
    <button
      type="button"
      onClick={() => {
        if (open) return
        setSleeping(false)
        store.feel('delighted', { over: 0.16, hold: 0.6 })
        onClick()
      }}
      onPointerEnter={() => {
        hoveredRef.current = true
        if (!open) {
          setSleeping(false)
          store.feel('curious', { over: 0.2, hold: 2.4 })
        }
      }}
      onPointerLeave={() => {
        hoveredRef.current = false
        if (!open) {
          store.feel(null, { over: 0.5 })
          setSleeping(true)
        }
      }}
      tabIndex={open ? -1 : 0}
      aria-hidden={open || undefined}
      aria-pressed={open}
      aria-label={label ?? 'Chat with AI'}
      title={label ?? 'Chat with AI (⌘J)'}
      className={`group grid h-11 min-w-0 shrink-0 origin-center place-items-center overflow-hidden rounded-lg bg-transparent transition-[width,margin,transform,opacity] ease-[cubic-bezier(0.32,0.72,0,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 motion-reduce:transition-none ${
        open
          ? 'pointer-events-none -mx-0.5 w-0 scale-0 opacity-0 duration-250'
          : 'w-11 cursor-pointer scale-100 opacity-100 duration-350'
      }`}
    >
      <div
        ref={wrapperRef}
        className="relative size-8 transition-transform duration-150 group-hover:scale-105 group-active:scale-90"
      >
        {/* Instant inline SVG mascot head (sleeping closed eyes) until WebGL paints */}
        <svg
          viewBox="0 0 160 160"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-200 ${
            canvasReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <defs>
            <linearGradient id="note-mascot-btn-grad" x1="25%" y1="10%" x2="75%" y2="95%">
              <stop offset="0%" stopColor={stops[0]} />
              <stop offset="52%" stopColor={stops[1]} />
              <stop offset="100%" stopColor={stops[2]} />
            </linearGradient>
          </defs>
          <rect x="26" y="28" width="108" height="104" rx="52" fill="url(#note-mascot-btn-grad)" />
          {sleeping ? (
            <>
              <path d="M 49 78 Q 59 85 69 78" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
              <path d="M 91 78 Q 101 85 111 78" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
            </>
          ) : (
            <>
              <rect x="52" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
              <rect x="94" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
              <path d="M 62 93 Q 80 107 98 93" fill="none" stroke="#FFFFFF" strokeWidth="6.5" strokeLinecap="round" />
            </>
          )}
        </svg>
        {!open ? (
          <Incantly
            incantly={store}
            framing="face"
            look={mascotLookProp(config.style)}
            lookAmount={config.lookAmount}
            lookSize={config.lookSize}
            className={`relative z-10 h-full w-full transition-opacity duration-200 ${
              canvasReady ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ) : null}
      </div>
    </button>
  )
}

export type MascotTutorState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'thinking'

/**
 * Full-body awake mascot inside the AI sidebar's welcome area (no circle background)
 * and inside the Whiteboard/Notebook Live Tutor dock.
 * Expands in as the top-bar mascot shrinks away; waves on the first open, then drops its hand
 * and reacts with live expressions, mouth movement, and talking hands when `tutorState` is active.
 */
export function AssistantSidebarMascot({
  tutorState,
  voiceLevelRef,
  form = 'figure',
  sizeClass = 'size-28',
  onClick,
}: {
  tutorState?: MascotTutorState
  voiceLevelRef?: React.MutableRefObject<((level: number | null) => void) | null>
  form?: 'figure' | 'ball'
  sizeClass?: string
  onClick?: () => void
} = {}) {
  const { config } = useMascotCustomization()
  const colourKey = mascotColourKey(config)
  const store = useMemo(() => {
    const s = createIncantly({
      head: config.head,
      body: config.body,
      restingMood: 'warm',
      spikiness: config.spikiness,
      followPointer: false,
      colours: buildMascotColours(config),
    })
    s.mouth(true)
    s.mouthStyle('open')
    s.talkingHands(true)
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial config only; live updates happen via effects below
  }, [])

  useEffect(() => {
    store.setColours(buildMascotColours(config))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colourKey tracks palette + customColor
  }, [store, colourKey])

  useEffect(() => {
    store.character({ head: config.head, body: config.body })
  }, [store, config.head, config.body])

  useEffect(() => {
    store.setSpikiness(config.spikiness)
  }, [store, config.spikiness])
  const [canvasReady, setCanvasReady] = useState(false)
  const containerRef = useRef<HTMLButtonElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    let raf2 = 0
    let boundCanvas: HTMLCanvasElement | null = null
    const onContextLost = () => setCanvasReady(false)
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return
        if (hasLiveWebGLContext(wrapperRef.current)) {
          setCanvasReady(true)
          boundCanvas = wrapperRef.current?.querySelector('canvas') ?? null
          boundCanvas?.addEventListener('webglcontextlost', onContextLost)
        }
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      boundCanvas?.removeEventListener('webglcontextlost', onContextLost)
    }
  }, [])

  // Expose real-time voice loudness hook so live audio drives mouth, talking hands, and vocal accents at 60fps
  useEffect(() => {
    if (!voiceLevelRef) return
    let lastAccentAt = 0
    voiceLevelRef.current = (level) => {
      store.voice(level)
      if (level !== null && level > 0.62) {
        const now = performance.now()
        if (now - lastAccentAt > 1600) {
          lastAccentAt = now
          try {
            store.accent()
          } catch {
            // ignore if activity just changed
          }
        }
      }
    }
    return () => {
      voiceLevelRef.current = null
      store.voice(null)
    }
  }, [store, voiceLevelRef])

  // Switch between full-body figure and compact glowing ball form
  useEffect(() => {
    store.form(form)
  }, [store, form])

  // Drive expressive activity & mood from the Live Tutor phase (never sad while working/drawing)
  useEffect(() => {
    if (!tutorState) return
    if (tutorState === 'connecting') {
      store.think()
      store.feel('curious', { over: 0.25 })
    } else if (tutorState === 'listening') {
      store.voice(null)
      store.listen()
      store.feel('curious', { over: 0.25 })
    } else if (tutorState === 'thinking') {
      store.voice(null)
      store.work()
      store.feel('playful', { over: 0.25 })
    } else if (tutorState === 'speaking') {
      store.explain()
      store.feel('warm', { over: 0.22 })
    } else {
      store.voice(null)
      store.idle()
      store.feel('warm', { over: 0.35 })
    }
  }, [store, tutorState])

  // Pop-in transformation; wave on the first open, then drop hand and keep watching the pointer
  useEffect(() => {
    const firstOpen = !hasWavedInSidebar
    if (firstOpen) {
      hasWavedInSidebar = true
      store.feel('delighted', { over: 0.25, hold: 2.2 })
      store.hands('wave', { hold: 2.2 })
    } else {
      store.feel('warm', { over: 0.25 })
    }
    if (prefersReducedMotion()) return
    containerRef.current?.animate(
      [
        { transform: 'scale(0.32)', opacity: 0 },
        { transform: 'scale(1.06)', opacity: 1, offset: 0.65 },
        { transform: 'scale(0.98)', opacity: 1, offset: 0.85 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 380, delay: 90, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
    )
  }, [store])

  const handleClick = () => {
    if (onClick) {
      onClick()
      return
    }
    store.feel('delighted', { over: 0.2, hold: 1.8 })
    store.hands('wave', { hold: 1.8 })
    if (prefersReducedMotion()) return
    wrapperRef.current?.animate(
      [
        { transform: 'translateY(0px) rotate(0deg) scale(1)' },
        { transform: 'translateY(-4px) rotate(-5deg) scale(1.04)', offset: 0.35 },
        { transform: 'translateY(-1px) rotate(4deg) scale(1.02)', offset: 0.7 },
        { transform: 'translateY(0px) rotate(0deg) scale(1)' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }

  const stops = getMascotStops(config)
  return (
    <button
      ref={containerRef}
      type="button"
      onClick={handleClick}
      aria-label={onClick ? (form === 'ball' ? 'Expand mascot to full figure' : 'Fold mascot into a ball') : 'Incantly assistant mascot'}
      className={`grid ${sizeClass} cursor-pointer place-items-center border-0 bg-transparent p-0 transition-[width,height,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 motion-reduce:transition-none`}
    >
      <div
        ref={wrapperRef}
        className={`relative h-full w-full drop-shadow-[0_6px_14px_rgba(30,86,178,0.18)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          form === 'ball' ? 'scale-[1.35]' : 'scale-100'
        }`}
      >
        <svg
          viewBox="0 0 160 160"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full p-2 transition-opacity duration-200 ${
            canvasReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <defs>
            <linearGradient id="sidebar-mascot-fallback-grad" x1="25%" y1="10%" x2="75%" y2="95%">
              <stop offset="0%" stopColor={stops[0]} />
              <stop offset="52%" stopColor={stops[1]} />
              <stop offset="100%" stopColor={stops[2]} />
            </linearGradient>
          </defs>
          <rect x="26" y="28" width="108" height="104" rx="52" fill="url(#sidebar-mascot-fallback-grad)" />
          <rect x="52" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
          <rect x="94" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
          <path d="M 62 94 Q 80 108 98 94" fill="none" stroke="#FFFFFF" strokeWidth="6.5" strokeLinecap="round" />
        </svg>
        <Incantly
          incantly={store}
          framing={form === 'ball' ? 'face' : 'bust'}
          look={mascotLookProp(config.style)}
          lookAmount={config.lookAmount}
          lookSize={config.lookSize}
          className={`relative z-10 h-full w-full transition-opacity duration-200 ${
            canvasReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    </button>
  )
}
