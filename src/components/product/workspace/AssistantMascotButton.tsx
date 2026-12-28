'use client'

import { useEffect, useRef, useState } from 'react'
import { getMascotStops, useMascotCustomization } from '@/hooks/use-mascot-customization'
import { MascotSvg, type MascotSvgMood } from './MascotSvg'

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Checks whether a mounted `<Incantly>` canvas actually obtained a live WebGL context (kept for MascotCustomizerModal). */
export function hasLiveWebGLContext(container: HTMLElement | null): boolean {
  const canvas = container?.querySelector('canvas')
  if (!canvas) return false
  try {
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
 * - Instant 0ms 2.5D animated SVG (zero WebGL overhead)
 * - Sleeps peacefully with closed eyes while closed; wakes up on hover or periodically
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
  const wrapperRef = useRef<HTMLDivElement>(null)
  const hoveredRef = useRef(false)
  const [sleeping, setSleeping] = useState(true)

  useEffect(() => {
    if (open) {
      setSleeping(false)
      return
    }
    setSleeping(true)
    if (prefersReducedMotion()) return
    let wakeTimer = 0
    let sleepTimer = 0
    const schedule = () => {
      wakeTimer = window.setTimeout(() => {
        if (!hoveredRef.current) {
          setSleeping(false)
          wrapperRef.current?.animate(
            [
              { transform: 'rotate(0deg) scale(1)' },
              { transform: 'rotate(-8deg) scale(1.06)', offset: 0.3 },
              { transform: 'rotate(7deg) scale(1.05)', offset: 0.65 },
              { transform: 'rotate(0deg) scale(1)' },
            ],
            { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
          )
          sleepTimer = window.setTimeout(() => {
            if (!hoveredRef.current) setSleeping(true)
            schedule()
          }, 2600)
        } else {
          schedule()
        }
      }, 14_000 + Math.random() * 10_000)
    }
    schedule()
    return () => {
      window.clearTimeout(wakeTimer)
      window.clearTimeout(sleepTimer)
    }
  }, [open])

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={() => {
        hoveredRef.current = true
        if (!open) setSleeping(false)
      }}
      onPointerLeave={() => {
        hoveredRef.current = false
        if (!open) setSleeping(true)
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
        <MascotSvg
          config={config}
          framing="face"
          mood={sleeping ? 'sleeping' : 'curious'}
          followPointer={!sleeping && !open}
          className="h-full w-full"
        />
      </div>
    </button>
  )
}

export type MascotTutorState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'thinking'

/**
 * Full-body awake 2.5D SVG mascot inside the AI sidebar's welcome area
 * and inside the Whiteboard/Notebook Live Tutor dock.
 */
export function AssistantSidebarMascot({
  tutorState,
  voiceLevelRef,
  onClick,
  sizeClass = 'size-[6.5rem]',
  form = 'figure',
}: {
  tutorState?: MascotTutorState
  voiceLevelRef?: React.MutableRefObject<((level: number | null) => void) | null>
  onClick?: () => void
  sizeClass?: string
  form?: 'figure' | 'ball'
}) {
  const { config } = useMascotCustomization()
  const containerRef = useRef<HTMLButtonElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!voiceLevelRef) return
    voiceLevelRef.current = (level) => {
      if (!wrapperRef.current) return
      const scale = level != null ? 1 + Math.min(0.08, level * 0.08) : 1
      wrapperRef.current.style.transform = scale === 1 ? '' : `scale(${scale.toFixed(3)})`
    }
    return () => {
      voiceLevelRef.current = null
    }
  }, [voiceLevelRef])

  const handleClick = () => {
    onClick?.()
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

  const svgMood: MascotSvgMood =
    tutorState === 'speaking'
      ? 'happy'
      : tutorState === 'thinking' || tutorState === 'connecting'
        ? 'working'
        : tutorState === 'listening'
          ? 'curious'
          : 'idle'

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
          form === 'ball' ? 'scale-[1.12]' : 'scale-100'
        }`}
      >
        <MascotSvg
          config={config}
          framing={form === 'ball' ? 'face' : 'bust'}
          form={form}
          mood={svgMood}
          followPointer
          className="h-full w-full"
        />
      </div>
    </button>
  )
}
