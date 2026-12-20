'use client'

import { useEffect, useRef, useState } from 'react'
import { ART_RECIPES, createArtJob, parseColorList, type ArtJob, type ArtName } from '@/components/product/workspace/glassArtModel'

type Pending = { job: ArtJob; priority: number; done: (canvas: HTMLCanvasElement) => void }

// One queue for the whole page: paintings run a few rows at a time, at most ~7 ms per frame.
const queue: Pending[] = []
const cache = new Map<string, Promise<HTMLCanvasElement>>()
let pumping = false

function pump() {
  if (pumping) return
  pumping = true
  const tick = () => {
    const until = performance.now() + 7
    while (queue.length && performance.now() < until) {
      const next = queue[0]
      if (!next.job.step(4)) continue
      queue.shift()
      const canvas = document.createElement('canvas')
      canvas.width = next.job.width
      canvas.height = next.job.height
      canvas.getContext('2d')?.putImageData(new ImageData(next.job.pixels, canvas.width, canvas.height), 0, 0)
      next.done(canvas)
    }
    if (queue.length) requestAnimationFrame(tick)
    else pumping = false
  }
  requestAnimationFrame(tick)
}

function paint(art: ArtName, seed: number, width: number, height: number, priority: number): Promise<HTMLCanvasElement> {
  const colors = getComputedStyle(document.documentElement).getPropertyValue(`--ui-art-${art}`)
  const key = JSON.stringify([art, seed, width, height, colors])
  let painted = cache.get(key)
  if (!painted) {
    painted = new Promise((done) => {
      let at = queue.length
      while (at > 1 && queue[at - 1].priority > priority) at--
      queue.splice(at, 0, { job: createArtJob(width, height, ART_RECIPES[art], parseColorList(colors), seed), priority, done })
      pump()
    })
    cache.set(key, painted)
  }
  return painted
}

/** Paints a seeded marble into a canvas, off the main frame budget. `ready` turns true when it is drawn. */
export function useGlassArt(art: ArtName, seed: number, width: number, height: number, density: number, priority = 0) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [readyKey, setReadyKey] = useState<string | null>(null)
  const pixelWidth = Math.round(width * density), pixelHeight = Math.round(height * density)
  const key = `${art}:${seed}:${pixelWidth}x${pixelHeight}`
  useEffect(() => {
    let live = true
    void paint(art, seed, pixelWidth, pixelHeight, priority).then((source) => {
      const canvas = ref.current
      if (!live || !canvas) return
      canvas.width = source.width
      canvas.height = source.height
      canvas.getContext('2d')?.drawImage(source, 0, 0)
      setReadyKey(key)
    })
    return () => { live = false }
  }, [art, seed, pixelWidth, pixelHeight, priority, key])
  return { ref, ready: readyKey === key }
}
