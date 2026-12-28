'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMascotCustomization } from '@/hooks/use-mascot-customization'
import { MascotSvg, type MascotSvgMood } from '../workspace/MascotSvg'

export type ReplyMascotMood = 'working' | 'searching' | 'happy' | 'error'

/**
 * Lightweight 2.5D animated SVG mascot beside each AI reply:
 * - Instant 0ms render, zero WebGL contexts (scales cleanly to 100+ chat turns)
 * - Expressive working, searching, happy, and error moods matching user customization
 */
export function AssistantReplyMascot({ mood }: { mood: ReplyMascotMood }) {
  const { config } = useMascotCustomization()
  const svgMood: MascotSvgMood =
    mood === 'searching' ? 'curious' : mood === 'working' ? 'working' : mood === 'happy' ? 'happy' : 'error'
  const effectiveConfig =
    mood === 'error' ? { ...config, customColor: '#EF4444' } : config

  return (
    <div
      aria-hidden="true"
      className="relative size-7 shrink-0 animate-[mascot-pop-in_360ms_cubic-bezier(0.22,1,0.36,1)_both] motion-reduce:animate-none"
    >
      <MascotSvg
        config={effectiveConfig}
        framing="face"
        mood={svgMood}
        followPointer={false}
        className="h-full w-full"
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
