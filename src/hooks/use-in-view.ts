'use client'

import { useCallback, useEffect, useState } from 'react'

/**
 * Whether an element is on screen. Returns a ref callback to put on the
 * element and the current answer (true until measured, so nothing flashes).
 */
export function useInView<T extends Element>(): [(node: T | null) => void, boolean] {
  const [node, setNode] = useState<T | null>(null)
  const [inView, setInView] = useState(true)
  useEffect(() => {
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true), { threshold: 0.2 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  const ref = useCallback((next: T | null) => setNode(next), [])
  return [ref, inView]
}
