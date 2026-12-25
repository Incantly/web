'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  FIGURE_NAMES,
  Incantly,
  createIncantly,
  defineFeeling,
  type FeelingName,
  type FigureName,
} from 'incantly-mascot'

const HERO_FIGURES: readonly FigureName[] = FIGURE_NAMES
const HERO_FEELINGS: readonly FeelingName[] = ['warm', 'curious', 'delighted', 'calm', 'playful']

/**
 * Luminous lighter-blue mascot palettes that cycle smoothly across sky azure,
 * icy cyan-blue, soft baby-blue, and airy periwinkle so both primary and
 * secondary blue shades stay light and visibly shift over time.
 */
const HERO_MASCOT_COLOURS = {
  feelings: {
    warm: ['#56A8FF', '#8CD0FF', '#D6EEFF'],
    curious: ['#38C6F8', '#7ADFFF', '#CCF2FF'],
    delighted: ['#68ADFF', '#9CD0FF', '#E4F3FF'],
    calm: ['#6B9EFF', '#A2C2FF', '#E2ECFF'],
    playful: ['#4FB3FF', '#85D2FF', '#D9F1FF'],
  },
} as const

let winkFeelingsReady = false
let WINK_LEFT: FeelingName = 'playful'
let WINK_RIGHT: FeelingName = 'playful'

function ensureWinkFeelings() {
  if (winkFeelingsReady) return
  winkFeelingsReady = true

  // Left-eye happy wink (left eye squints smaller, right eye beams wide, big smile)
  WINK_LEFT = defineFeeling(
    'hero-wink-left',
    {
      head: ['#5CB6FF', '#94D5FF', '#E5F5FF'],
      body: ['#E5F5FF', '#94D5FF', '#5CB6FF'],
      eyeWide: 1.18,
      eyeTall: 1.04,
      eyeTilt: -18,
      eyeSize: 1.14,
      uneven: 0.62,
      lidBottom: 0.25,
      lidBottomLean: 0.2,
      roll: -0.16,
      lean: 0.04,
      bounce: 0.72,
      pop: 0.55,
      swirl: 0.7,
    },
    { pleasure: 0.92, arousal: 0.52, dominance: 0.48 },
    'delighted',
  )

  // Right-eye happy wink (right eye squints into a cute wink, left eye beams wide, big smile)
  WINK_RIGHT = defineFeeling(
    'hero-wink-right',
    {
      head: ['#48C2FF', '#89DCFF', '#DCF4FF'],
      body: ['#DCF4FF', '#89DCFF', '#48C2FF'],
      eyeWide: 1.18,
      eyeTall: 1.04,
      eyeTilt: -18,
      eyeSize: 1.14,
      uneven: -0.62,
      lidBottom: 0.25,
      lidBottomLean: 0.2,
      roll: 0.16,
      lean: 0.04,
      bounce: 0.72,
      pop: 0.55,
      swirl: 0.7,
    },
    { pleasure: 0.94, arousal: 0.44, dominance: 0.56 },
    'delighted',
  )
}

/**
 * Interactive mascot head in the hero section.
 * - Follows the visitor's mouse pointer (`followPointer: true`).
 * - Cycles smoothly across lighter shades of blue and head shapes.
 * - On touch (hover or click), shakes happily, smiles, and winks with either eye randomly.
 */
export function HeroMascot() {
  const [store] = useState(() => {
    ensureWinkFeelings()
    return createIncantly({
      figure: HERO_FIGURES[0] ?? 'visitor',
      restingMood: 'warm',
      followPointer: true,
      colours: HERO_MASCOT_COLOURS,
    })
  })

  const [index, setIndex] = useState(0)
  const [canvasReady, setCanvasReady] = useState(false)
  const [inView, setInView] = useState(true)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const winkTimerRef = useRef<number | null>(null)
  const lastTouchRef = useRef(0)
  const moodIndexRef = useRef(0)

  // Detect when WebGL canvas has painted its first frame so the SSR inline SVG hands off seamlessly
  useEffect(() => {
    let cancelled = false
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return
        const canvas = wrapperRef.current?.querySelector('canvas')
        const hasGl = Boolean(canvas && (canvas.width > 0 || canvas.getContext('webgl2') || canvas.getContext('webgl')))
        if (hasGl) setCanvasReady(true)
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [])

  // Pause background colour/shape timers while the hero is scrolled off-screen
  useEffect(() => {
    const el = buttonRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.05 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const clearWinkTimer = useCallback(() => {
    if (winkTimerRef.current !== null) {
      window.clearTimeout(winkTimerRef.current)
      winkTimerRef.current = null
    }
  }, [])

  const triggerHappyShakeAndWink = useCallback(
    (advanceShape: boolean) => {
      const now = performance.now()
      if (!advanceShape && now - lastTouchRef.current < 900) return
      lastTouchRef.current = now

      clearWinkTimer()

      if (advanceShape) {
        setIndex((prev) => {
          const next = (prev + 1) % HERO_FIGURES.length
          store.character({ figure: HERO_FIGURES[next]! })
          return next
        })
      }

      // 1. Happy shake animation on the mascot head
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      if (!reduced && wrapperRef.current && typeof wrapperRef.current.animate === 'function') {
        wrapperRef.current.animate(
          [
            { transform: 'rotate(0deg) translateY(0px) scale(1)' },
            { transform: 'rotate(-8deg) translateY(-5px) scale(1.06)', offset: 0.16 },
            { transform: 'rotate(8deg) translateY(-7px) scale(1.08)', offset: 0.34 },
            { transform: 'rotate(-6deg) translateY(-4px) scale(1.06)', offset: 0.54 },
            { transform: 'rotate(5deg) translateY(-2px) scale(1.03)', offset: 0.74 },
            { transform: 'rotate(-2deg) translateY(0px) scale(1.01)', offset: 0.88 },
            { transform: 'rotate(0deg) translateY(0px) scale(1)' },
          ],
          {
            duration: 520,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        )
      }

      // 2. Immediately break into a bright, happy smile
      store.feel('delighted', { over: 0.2, hold: 0.55 })

      // 3. Follow right into a cheeky random-eye wink (left or right)
      const winkFeeling = Math.random() < 0.5 ? WINK_LEFT : WINK_RIGHT
      winkTimerRef.current = window.setTimeout(() => {
        store.feel(winkFeeling, { over: 0.2, hold: 0.95 })
        winkTimerRef.current = null
      }, 300)
    },
    [clearWinkTimer, store],
  )

  useEffect(() => {
    if (
      !inView ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      return
    }

    // Smoothly shift between lighter shades of blue (and cycle head shapes gently)
    const colorTimer = window.setInterval(() => {
      moodIndexRef.current = (moodIndexRef.current + 1) % HERO_FEELINGS.length
      const nextMood = HERO_FEELINGS[moodIndexRef.current]!
      store.setRestingMood(nextMood)
      if (winkTimerRef.current === null) {
        store.feel(nextMood, { over: 1.2, hold: 3.4 })
      }
    }, 3800)

    const shapeTimer = window.setInterval(() => {
      setIndex((prev) => {
        const next = (prev + 1) % HERO_FIGURES.length
        store.character({ figure: HERO_FIGURES[next]! })
        return next
      })
    }, 6200)

    return () => {
      window.clearInterval(colorTimer)
      window.clearInterval(shapeTimer)
      clearWinkTimer()
    }
  }, [clearWinkTimer, inView, store])

  const currentFigure = HERO_FIGURES[index] ?? 'visitor'

  return (
    <button
      ref={buttonRef}
      type="button"
      onPointerEnter={() => triggerHappyShakeAndWink(false)}
      onClick={() => triggerHappyShakeAndWink(true)}
      aria-label={`Incantly mascot (${currentFigure}). Hover or click to make it smile, shake, and wink.`}
      title="Touch me!"
      className="group relative mb-3 grid size-[clamp(9.5rem,17vw,12.5rem)] cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
    >
      <div
        ref={wrapperRef}
        className="relative h-full w-full drop-shadow-[0_10px_24px_rgba(30,86,178,0.28)]"
      >
        {/* Instant SSR inline SVG mascot head: paints at 0ms with zero blank flash, then fades out once WebGL mounts */}
        <svg
          viewBox="0 0 160 160"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-200 ${
            canvasReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <defs>
            <linearGradient id="hero-mascot-ssr-grad" x1="25%" y1="10%" x2="75%" y2="95%">
              <stop offset="0%" stopColor="#56A8FF" />
              <stop offset="52%" stopColor="#8CD0FF" />
              <stop offset="100%" stopColor="#D6EEFF" />
            </linearGradient>
          </defs>
          <rect x="26" y="28" width="108" height="104" rx="52" fill="url(#hero-mascot-ssr-grad)" />
          <rect x="52" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
          <rect x="94" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
          <path
            d="M 62 93 Q 80 107 98 93"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
        </svg>
        <Incantly
          incantly={store}
          framing="face"
          still={!inView}
          className={`relative z-10 h-full w-full transition-opacity duration-200 ${
            canvasReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    </button>
  )
}
