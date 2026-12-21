'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  FIGURE_NAMES,
  Incantly,
  createIncantly,
  type FeelingName,
  type FigureName,
} from 'incantly-mascot'

const HERO_FIGURES: readonly FigureName[] = FIGURE_NAMES
const HERO_FEELINGS: readonly FeelingName[] = ['warm', 'curious', 'delighted', 'calm']

/**
 * Brand-harmonized mascot palette built from Incantly's landing page blues
 * (`#2b62d9`, `#2459c4`, `#99cdfc`) paired with complementary secondary tones
 * (pine `#3e6b51`, warm sunlit gold `#fce7b2`, and deep sapphire `#1e3a8a`).
 */
const HERO_MASCOT_COLOURS = {
  feelings: {
    warm: ['#2459c4', '#2b62d9', '#7ebdfb'],
    curious: ['#1e3a8a', '#2b62d9', '#3e6b51'],
    delighted: ['#2b62d9', '#4f8ff7', '#fce7b2'],
    calm: ['#1d4ed8', '#3b82f6', '#bfdbfe'],
  },
} as const

/**
 * Interactive mascot head in the hero section. Follows the visitor's mouse
 * pointer automatically (`followPointer: true`) and morphs cleanly across
 * mascot head shapes on click or on a gentle ambient cadence.
 */
export function HeroMascot() {
  const [store] = useState(() =>
    createIncantly({
      figure: HERO_FIGURES[0] ?? 'visitor',
      restingMood: 'warm',
      followPointer: true,
      colours: HERO_MASCOT_COLOURS,
    }),
  )
  const [index, setIndex] = useState(0)

  const cycleShape = useCallback(
    (interactive: boolean) => {
      setIndex((prev) => {
        const next = (prev + 1) % HERO_FIGURES.length
        const figure = HERO_FIGURES[next]!
        store.character({ figure })
        if (interactive) {
          store.feel('delighted', { over: 0.35, hold: 1.8 })
        } else {
          const mood = HERO_FEELINGS[next % HERO_FEELINGS.length]!
          store.feel(mood, { over: 0.7, hold: 3.2 })
        }
        return next
      })
    },
    [store],
  )

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const id = window.setInterval(() => cycleShape(false), 5500)
    return () => window.clearInterval(id)
  }, [cycleShape])

  const currentFigure = HERO_FIGURES[index] ?? 'visitor'

  return (
    <button
      type="button"
      onClick={() => cycleShape(true)}
      aria-label={`Incantly mascot (${currentFigure}). Click to switch head shape.`}
      title="Click to switch shape"
      className="group relative mb-3 grid size-[clamp(9.5rem,17vw,12.5rem)] cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 transition-transform duration-200 hover:scale-[1.04] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
    >
      <div className="h-full w-full">
        <Incantly incantly={store} framing="face" className="h-full w-full" />
      </div>
    </button>
  )
}
