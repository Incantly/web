'use client'

import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

export default function ScrollRoot({
  children,
  curl = false,
}: {
  children: React.ReactNode
  /** Only pages that use `--curl` CSS transforms opt into per-frame root style updates. */
  curl?: boolean
}) {
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (curl) document.documentElement.style.setProperty('--curl', '0')
    if (reduced) return

    const lenis = new Lenis({
      anchors: true,
      lerp: 0.11,
      autoRaf: true,
    })

    let activity = 0
    const onScroll = (instance: Lenis) => {
      if (!curl) return
      const target = Math.min(1, Math.abs(instance.velocity) / 2.4)
      const blend = target > activity ? 0.22 : 0.08
      activity += (target - activity) * blend
      document.documentElement.style.setProperty('--curl', activity.toFixed(4))
    }
    if (curl) lenis.on('scroll', onScroll)

    const ro = new ResizeObserver(() => {
      lenis.resize()
    })
    ro.observe(document.documentElement)

    return () => {
      ro.disconnect()
      if (curl) lenis.off('scroll', onScroll)
      lenis.destroy()
      if (curl) document.documentElement.style.setProperty('--curl', '0')
    }
  }, [curl])

  return <>{children}</>
}
