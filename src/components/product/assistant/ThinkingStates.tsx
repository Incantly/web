'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Incantly, createIncantly, defineFeeling, type FeelingName } from 'incantly-mascot'
import { hasLiveWebGLContext } from '../workspace/AssistantMascotButton'
import {
  buildMascotColours,
  getMascotStops,
  mascotColourKey,
  mascotLookProp,
  useMascotCustomization,
} from '@/hooks/use-mascot-customization'

const REPLY_MASCOT_COLOURS = {
  feelings: {
    warm: ['#56A8FF', '#8CD0FF', '#D6EEFF'],
    curious: ['#38C6F8', '#7ADFFF', '#CCF2FF'],
    focused: ['#469BFF', '#7CC6FF', '#D4EDFF'],
    delighted: ['#68ADFF', '#9CD0FF', '#E4F3FF'],
    sad: ['#EF4444', '#F87171', '#FECACA'],
  },
} as const

let errorSadReady = false
let ERROR_SAD_FEELING: FeelingName = 'sad'

function ensureErrorSadFeeling() {
  if (errorSadReady) return
  errorSadReady = true
  ERROR_SAD_FEELING = defineFeeling(
    'reply-error-sad',
    {
      head: ['#EF4444', '#F87171', '#FECACA'],
      body: ['#FECACA', '#F87171', '#EF4444'],
      eyeWide: 0.94,
      eyeTall: 0.82,
      eyeTilt: 18,
      eyeSize: 0.96,
      lidTop: 0.28,
      lidTopLean: 0.22,
      nod: 0.14,
      roll: -0.06,
      bounce: 0.05,
      glow: 0.35,
    },
    { pleasure: -0.78, arousal: -0.35, dominance: -0.55 },
    'sad',
  )
}

export type ReplyMascotMood = 'working' | 'searching' | 'happy' | 'error'

/**
 * Compact mascot head displayed alongside each assistant reply:
 * - Pops in from tiny -> enlarged -> settled small the instant a turn starts.
 * - Shows a working/searching emotion while the agent is thinking.
 * - Switches to a happy delighted expression when the response arrives.
 * - Turns red and sad if the request fails (network/server error) or stops.
 */
export function AssistantReplyMascot({ mood }: { mood: ReplyMascotMood }) {
  const { config } = useMascotCustomization()
  const colourKey = mascotColourKey(config)
  const stops = getMascotStops(config)
  const store = useMemo(() => {
    ensureErrorSadFeeling()
    return createIncantly({
      head: config.head,
      body: config.body,
      restingMood: 'warm',
      spikiness: config.spikiness,
      followPointer: false,
      colours: buildMascotColours(config, true),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial config only; live updates happen via effects below
  }, [])

  useEffect(() => {
    store.setColours(buildMascotColours(config, true))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colourKey tracks palette + customColor
  }, [store, colourKey])

  useEffect(() => {
    store.character({ head: config.head, body: config.body })
  }, [store, config.head, config.body])

  useEffect(() => {
    store.setSpikiness(config.spikiness)
  }, [store, config.spikiness])
  const [canvasReady, setCanvasReady] = useState(false)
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

  useEffect(() => {
    if (mood === 'searching') {
      store.search()
      store.feel('curious', { over: 0.25 })
    } else if (mood === 'working') {
      store.think()
      store.feel('focused', { over: 0.25 })
    } else if (mood === 'happy') {
      store.idle()
      store.feel('delighted', { over: 0.25, hold: 2.6 })
    } else {
      store.idle()
      store.feel(ERROR_SAD_FEELING, { over: 0.22 })
    }
  }, [mood, store])

  const isError = mood === 'error'
  const gradId = isError ? 'reply-mascot-err-grad' : 'reply-mascot-ok-grad'

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className="relative size-7 shrink-0 animate-[mascot-pop-in_360ms_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none"
    >
      <svg
        viewBox="0 0 160 160"
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-200 ${
          canvasReady ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <defs>
          <linearGradient id={gradId} x1="25%" y1="10%" x2="75%" y2="95%">
            {isError ? (
              <>
                <stop offset="0%" stopColor="#EF4444" />
                <stop offset="55%" stopColor="#F87171" />
                <stop offset="100%" stopColor="#FECACA" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor={stops[0]} />
                <stop offset="52%" stopColor={stops[1]} />
                <stop offset="100%" stopColor={stops[2]} />
              </>
            )}
          </linearGradient>
        </defs>
        <rect x="20" y="24" width="120" height="112" rx="56" fill={`url(#${gradId})`} />
        <rect x="49" y="70" width="16" height="8" rx="4" fill="#FFFFFF" />
        <rect x="95" y="70" width="16" height="8" rx="4" fill="#FFFFFF" />
        {isError ? (
          <path d="M 60 105 Q 80 91 100 105" fill="none" stroke="#FFFFFF" strokeWidth="7.5" strokeLinecap="round" />
        ) : (
          <path d="M 60 95 Q 80 110 100 95" fill="none" stroke="#FFFFFF" strokeWidth="7.5" strokeLinecap="round" />
        )}
      </svg>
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
    </div>
  )
}

/**
 * Transitions.dev "Thinking states" shimmer + vertical cross-blur text swap.
 * Driven by live assistant progress/tool labels (e.g. "Searching your materials…", "Searching the web…").
 *
 * Two-phase transition matching transitions.dev P28:
 * 1. Outgoing text mounts at rest (`y: 0, blur: 0, opacity: 1`) and incoming mounts at `.is-enter-start` (`y: +8px, blur: 2px, opacity: 0`).
 * 2. After reflow: outgoing immediately transitions to `.is-exit` (`y: -8px, blur: 2px, opacity: 0` over 150ms),
 *    and after `--think-gap` (50ms) incoming releases `.is-enter-start` to glide up into place.
 */
export function ThinkingStatus({
  label,
  compact = false,
  shimmer = true,
  inheritColor = false,
}: {
  label: string
  compact?: boolean
  shimmer?: boolean
  inheritColor?: boolean
}) {
  const [state, setState] = useState<{
    current: string
    leaving: string | null
    exiting: boolean
    entering: boolean
  }>({
    current: label,
    leaving: null,
    exiting: false,
    entering: false,
  })
  const liveRef = useRef<HTMLSpanElement>(null)
  const leaveRef = useRef<HTMLSpanElement>(null)

  if (state.current !== label) {
    setState({ current: label, leaving: state.current, exiting: false, entering: true })
  }

  useLayoutEffect(() => {
    if (!state.entering) return
    // Force layout flush so both the outgoing start pose and incoming .is-enter-start paint before transitioning
    if (leaveRef.current) void leaveRef.current.offsetWidth
    if (liveRef.current) void liveRef.current.offsetWidth

    const exitFrame = requestAnimationFrame(() => {
      setState((prev) => (prev.leaving ? { ...prev, exiting: true } : prev))
    })
    const release = window.setTimeout(() => {
      setState((prev) => (prev.entering ? { ...prev, entering: false } : prev))
    }, 50)
    return () => {
      cancelAnimationFrame(exitFrame)
      window.clearTimeout(release)
    }
  }, [state.entering, state.current])

  useEffect(() => {
    if (state.leaving === null) return
    const done = window.setTimeout(() => {
      setState((prev) => (prev.leaving !== null ? { ...prev, leaving: null, exiting: false } : prev))
    }, 230)
    return () => window.clearTimeout(done)
  }, [state.leaving])

  const sizerText = state.leaving && state.leaving.length > state.current.length ? state.leaving : state.current

  return (
    <span
      className={`t-think${compact ? ' t-think--sm' : ''}${shimmer ? '' : ' t-think--settled'}${inheritColor ? ' t-think--inherit' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="t-think-sizer" aria-hidden="true">
        {sizerText}
      </span>
      {state.leaving ? (
        <span
          ref={leaveRef}
          className={`t-think-text${state.exiting ? ' is-exit' : ''}`}
          data-text={state.leaving}
          aria-hidden="true"
        >
          {state.leaving}
        </span>
      ) : null}
      <span
        ref={liveRef}
        className={`t-think-text${state.entering ? ' is-enter-start' : ''}`}
        data-text={state.current}
      >
        {state.current}
      </span>
    </span>
  )
}
