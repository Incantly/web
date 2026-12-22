'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Incantly, createIncantly, type FeelingName } from 'incantly-mascot'

/** Matches the HeroMascot's luminous light-blue palette so the same mascot greets visitors here. */
const SHOWCASE_MASCOT_COLOURS = {
  feelings: {
    warm: ['#56A8FF', '#8CD0FF', '#D6EEFF'],
    curious: ['#38C6F8', '#7ADFFF', '#CCF2FF'],
    delighted: ['#68ADFF', '#9CD0FF', '#E4F3FF'],
    calm: ['#6B9EFF', '#A2C2FF', '#E2ECFF'],
    playful: ['#4FB3FF', '#85D2FF', '#D9F1FF'],
  },
} as const

type ShowcaseMascotProps = {
  inView: boolean
  sceneTab: string
  phase: 'idle' | 'generating' | 'live'
  touring: boolean
}

export function ShowcaseMascot({ inView, sceneTab, phase, touring }: ShowcaseMascotProps) {
  const [store] = useState(() =>
    createIncantly({
      figure: 'visitor',
      restingMood: 'warm',
      followPointer: true,
      colours: SHOWCASE_MASCOT_COLOURS,
    }),
  )
  const [caption, setCaption] = useState('Click any tab to explore!')
  const mascotRef = useRef<HTMLDivElement>(null)
  const greetedRef = useRef(false)
  const prevTabRef = useRef(sceneTab)
  const prevPhaseRef = useRef(phase)

  const bounce = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    mascotRef.current?.animate(
      [
        { transform: 'translateY(0px) rotate(0deg)' },
        { transform: 'translateY(-5px) rotate(-5deg)', offset: 0.35 },
        { transform: 'translateY(-2px) rotate(4deg)', offset: 0.7 },
        { transform: 'translateY(0px) rotate(0deg)' },
      ],
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [])

  // Wave hello the first time the showcase scrolls into view
  useEffect(() => {
    if (!inView || greetedRef.current) return
    greetedRef.current = true
    store.feel('warm', { over: 0.35, hold: 2.6 })
    store.hands('wave', { hold: 2.8 })
    setCaption(touring ? 'Watch it turn notes into visuals!' : 'Click any tab to explore!')
  }, [inView, store, touring])

  // React when the visitor (or tour) switches notes
  useEffect(() => {
    if (prevTabRef.current === sceneTab) return
    prevTabRef.current = sceneTab
    store.explain()
    store.feel('playful', { over: 0.3, hold: 1.8 })
    store.hands('point', { hold: 1.6 })
    setCaption(`Exploring ${sceneTab}`)
  }, [sceneTab, store])

  // React to visual generation & live interactive state
  useEffect(() => {
    if (prevPhaseRef.current === phase) return
    prevPhaseRef.current = phase
    if (phase === 'generating') {
      store.think()
      store.feel('curious', { over: 0.25, hold: 1.8 })
      setCaption('Building interactive visual…')
    } else if (phase === 'live') {
      store.idle()
      store.feel('delighted', { over: 0.25, hold: 2.2 })
      store.hands('thumbs-up', { hold: 2.2 })
      setCaption('Live! Try the controls below')
    } else {
      const mood: FeelingName = 'warm'
      store.idle()
      store.feel(mood, { over: 0.4 })
    }
  }, [phase, store])

  const handleWave = () => {
    bounce()
    store.feel('delighted', { over: 0.2, hold: 2.2 })
    store.hands('wave', { hold: 2.2 })
    setCaption('Hey! Try clicking inside the note')
  }

  return (
    <div className="inline-flex max-w-full items-center gap-2 sm:gap-2.5">
      <div className="inline-flex min-w-0 items-center gap-2 rounded-full border border-[#99CDFC]/70 bg-raised/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-[0_2px_10px_rgba(43,98,217,0.08)] sm:px-3.5">
        <span className="size-1.5 shrink-0 rounded-full bg-[#38A1F8]" aria-hidden="true" />
        <span className="truncate">{caption}</span>
      </div>
      <button
        type="button"
        onClick={handleWave}
        onPointerEnter={() => {
          store.hands('wave', { hold: 1.8 })
          store.feel('delighted', { over: 0.25, hold: 1.8 })
        }}
        aria-label="Incantly mascot waving. Click to wave back."
        title="Click to wave!"
        className="relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 sm:size-[5.5rem]"
      >
        <div ref={mascotRef} className="h-full w-full drop-shadow-[0_6px_14px_rgba(30,86,178,0.22)]">
          <Incantly incantly={store} framing="bust" className="h-full w-full" />
        </div>
      </button>
    </div>
  )
}
