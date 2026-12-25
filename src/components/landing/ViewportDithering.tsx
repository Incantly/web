'use client'

import { useEffect, useRef, useState } from 'react'
import { Dithering } from '@paper-design/shaders-react'

/**
 * Viewport-gated wrapper around `@paper-design/shaders-react` `<Dithering />`:
 * - Defers mounting the WebGL shader until the section approaches the viewport (`rootMargin: 250px`).
 * - Pauses shader animation (`speed={0}`) whenever scrolled off-screen so off-screen sections
 *   consume 0 GPU while scrolling.
 */
export function ViewportDithering({
  speed = 0.25,
  colorBack,
  colorFront,
  className = 'h-full w-full',
}: {
  speed?: number
  colorBack: string
  colorFront: string
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = hostRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setMounted(true)
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isVis = Boolean(entry?.isIntersecting)
        setVisible(isVis)
        if (isVis) setMounted(true)
      },
      { rootMargin: '250px 0px', threshold: 0.01 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={hostRef} aria-hidden="true" className={className}>
      {mounted ? (
        <Dithering
          speed={visible ? speed : 0}
          shape="warp"
          type="4x4"
          size={4}
          scale={1}
          frame={5929.724999967142}
          colorBack={colorBack}
          colorFront={colorFront}
          style={{ width: '100%', height: '100%' }}
        />
      ) : null}
    </div>
  )
}
