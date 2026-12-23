'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { AppIcon } from '../AppIcon'

const BAR_COUNT = 44

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

/** Deterministic organic voice-waveform fallback (0.14..1.0) when raw PCM isn't decoded yet. */
function fallbackPeaks(seedText: string): number[] {
  let hash = 2166136261
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const nextRand = () => {
    hash ^= hash << 13
    hash ^= hash >>> 17
    hash ^= hash << 5
    return ((hash >>> 0) % 1000) / 1000
  }
  const peaks: number[] = []
  for (let i = 0; i < BAR_COUNT; i += 1) {
    const t = i / (BAR_COUNT - 1)
    const phrase =
      Math.abs(Math.sin(t * Math.PI * 3.4 + 0.35)) * 0.65 +
      Math.abs(Math.sin(t * Math.PI * 7.8 + 1.1)) * 0.35
    const edgeFade =
      Math.sin(Math.min(1, t * 7) * (Math.PI / 2)) *
      Math.sin(Math.min(1, (1 - t) * 7) * (Math.PI / 2))
    const jitter = 0.72 + nextRand() * 0.48
    peaks.push(Math.max(0.14, Math.min(1, phrase * edgeFade * jitter * 1.15)))
  }
  return peaks
}

/**
 * Slim single-row voice-memo waveform player:
 * - Play/pause button on the left, compact vertical-bar waveform in the center with an
 *   Incantly-blue playhead, and zero-padded MM:SS timer on the right.
 */
export function WavyAudioPlayer({ src, title }: { src: string; title?: string }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState('')
  const [decodedPeaks, setDecodedPeaks] = useState<{ src: string; peaks: number[] } | null>(null)

  const fallback = useMemo(() => fallbackPeaks(title || src), [title, src])
  const peaks = decodedPeaks?.src === src ? decodedPeaks.peaks : fallback

  // Decode actual audio amplitude peaks into BAR_COUNT buckets when available
  useEffect(() => {
    let cancelled = false
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return

    void (async () => {
      try {
        const res = await fetch(src)
        if (!res.ok || cancelled) return
        const buf = await res.arrayBuffer()
        if (cancelled) return
        const ctx = new AudioCtx()
        try {
          const decoded = await ctx.decodeAudioData(buf.slice(0))
          if (cancelled) return
          const channel = decoded.getChannelData(0)
          const blockSize = Math.max(1, Math.floor(channel.length / BAR_COUNT))
          const raw: number[] = []
          let maxVal = 0.001
          for (let i = 0; i < BAR_COUNT; i += 1) {
            const start = i * blockSize
            const end = Math.min(channel.length, start + blockSize)
            let sum = 0
            for (let j = start; j < end; j += 1) {
              sum += Math.abs(channel[j]!)
            }
            const avg = sum / Math.max(1, end - start)
            if (avg > maxVal) maxVal = avg
            raw.push(avg)
          }
          const normalized = raw.map((v) => Math.max(0.14, Math.min(1, Math.pow(v / maxVal, 0.72))))
          if (!cancelled) setDecodedPeaks({ src, peaks: normalized })
        } finally {
          void ctx.close()
        }
      } catch {
        // Organic fallback peaks stay active if CORS/codec prevents client-side decoding
      }
    })()

    return () => { cancelled = true }
  }, [src])

  // Smooth 60fps playhead interpolation while playing
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      if (audioRef.current && !draggingRef.current) {
        setCurrentTime(audioRef.current.currentTime)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0
  const hasProgress = currentTime > 0.01 || playing
  const splitIndex = hasProgress ? Math.round(progress * BAR_COUNT) : BAR_COUNT

  function togglePlay() {
    const audio = audioRef.current
    if (!audio) return
    setError('')
    if (audio.paused) {
      void audio.play().catch(() => setError('Couldn’t start audio playback.'))
    } else {
      audio.pause()
    }
  }

  function seekToClientX(clientX: number) {
    const audio = audioRef.current
    const track = trackRef.current
    if (!audio || !track || !duration) return
    const rect = track.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    audio.currentTime = ratio * duration
    setCurrentTime(audio.currentTime)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    draggingRef.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    seekToClientX(event.clientX)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return
    seekToClientX(event.clientX)
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return
    draggingRef.current = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div className="space-y-1">
      <div
        role="region"
        aria-label={title ? `Audio player: ${title}` : 'Audio player'}
        className="flex items-center gap-3 rounded-2xl border border-default bg-raised px-3 py-2"
      >
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => { if (!draggingRef.current) setCurrentTime(event.currentTarget.currentTime) }}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
          onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
          onError={() => setError('Couldn’t load this audio file.')}
        />

        {/* Left: compact Play/Pause button */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full bg-surface text-foreground transition-colors hover:bg-foreground hover:text-inverse active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60"
        >
          <AppIcon name={playing ? 'pause' : 'play'} className={`size-3.5 ${playing ? '' : 'translate-x-[0.5px]'}`} />
        </button>

        {/* Center: slim vertical-bar waveform with Incantly-blue playhead */}
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Audio progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={(event) => {
            const audio = audioRef.current
            if (!audio || !duration) return
            if (event.key === 'ArrowRight') {
              event.preventDefault()
              audio.currentTime = Math.min(duration, audio.currentTime + 5)
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault()
              audio.currentTime = Math.max(0, audio.currentTime - 5)
            } else if (event.key === ' ') {
              event.preventDefault()
              togglePlay()
            }
          }}
          className="relative flex h-8 min-w-0 flex-1 cursor-pointer touch-none select-none items-center justify-between gap-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/50 focus-visible:rounded-lg"
        >
          {peaks.map((amp, index) => {
            const played = index < splitIndex
            const heightPct = played ? Math.round(16 + amp * 84) : 10
            return (
              <span
                key={index}
                aria-hidden="true"
                style={{ height: `${heightPct}%` }}
                className={`w-[2px] shrink-0 rounded-full transition-[height,background-color] duration-150 ${
                  played ? 'bg-foreground/90' : 'bg-default'
                }`}
              />
            )
          })}

          {hasProgress ? (
            <span
              aria-hidden="true"
              style={{ left: `${progress * 100}%` }}
              className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 rounded-full bg-[#2B62D9]"
            />
          ) : null}
        </div>

        {/* Right: zero-padded MM:SS timer */}
        <span className="shrink-0 font-mono text-[0.72rem] font-medium tabular-nums tracking-[0.03em] text-subtle">
          {formatClock(hasProgress ? currentTime : duration)}
        </span>
      </div>

      {error ? <p role="alert" className="px-2 text-xs text-danger">{error}</p> : null}
    </div>
  )
}
