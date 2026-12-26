'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Incantly, createIncantly } from 'incantly-mascot'
import { AppIcon } from '../AppIcon'
import { hasLiveWebGLContext } from './AssistantMascotButton'
import {
  buildMascotColours,
  getMascotStops,
  isBodyAllowedForHead,
  MASCOT_BODIES,
  MASCOT_FIGURES,
  MASCOT_HEADS,
  MASCOT_PALETTES,
  MASCOT_STYLES,
  mascotColourKey,
  mascotLookProp,
  useMascotCustomization,
} from '@/hooks/use-mascot-customization'
import { Dialog, buttonPrimary, buttonSecondary, iconButton } from './ui'

/**
 * Interactive modal launched from the Home page top-bar mascot head:
 * - Clean borderless header (no top divider line)
 * - Sticky live mascot preview pinned at the top while scrolling controls below
 * - Customize 6 styles, preset shapes, individual head shape & body shape, colors, and sliders
 */
export function MascotCustomizerModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { config, update, reset } = useMascotCustomization()
  const [form, setForm] = useState<'figure' | 'ball'>('figure')
  const [glMounted, setGlMounted] = useState(false)
  const [canvasReady, setCanvasReady] = useState(false)
  const previewRef = useRef<HTMLDivElement>(null)
  const colourKey = mascotColourKey(config)
  const stops = getMascotStops(config)

  // Create the preview store once; colours, head/body, and spikiness all update live in place without recreating WebGL.
  const store = useMemo(() => {
    const s = createIncantly({
      head: config.head,
      body: config.body,
      restingMood: 'warm',
      spikiness: config.spikiness,
      followPointer: true,
      colours: buildMascotColours(config),
    })
    s.mouth(true)
    s.mouthStyle('open')
    s.talkingHands(true)
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial config only; live updates happen via effects below
  }, [])

  useEffect(() => {
    store.setColours(buildMascotColours(config))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- colourKey tracks palette + customColor
  }, [store, colourKey])

  useEffect(() => {
    store.character({ head: config.head, body: config.body })
  }, [store, config.head, config.body])

  useEffect(() => {
    store.setSpikiness(config.spikiness)
  }, [store, config.spikiness])

  useEffect(() => {
    store.form(form)
  }, [store, form])

  useEffect(() => {
    if (!open) {
      setGlMounted(false)
      setCanvasReady(false)
      return
    }
    store.feel('delighted', { over: 0.25, hold: 1.8 })
    store.hands('wave', { hold: 1.8 })
    // Defer WebGL canvas creation by one frame so the modal opens instantly without blocking click paint (critical on Brave).
    let cancelled = false
    const frame = requestAnimationFrame(() => {
      if (!cancelled) setGlMounted(true)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [open, store])

  useEffect(() => {
    if (!open || !glMounted) return
    let cancelled = false
    let raf2 = 0
    let boundCanvas: HTMLCanvasElement | null = null
    const onContextLost = () => setCanvasReady(false)
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (cancelled) return
        if (hasLiveWebGLContext(previewRef.current)) {
          setCanvasReady(true)
          boundCanvas = previewRef.current?.querySelector('canvas') ?? null
          boundCanvas?.addEventListener('webglcontextlost', onContextLost)
        } else {
          setCanvasReady(false)
        }
      })
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      boundCanvas?.removeEventListener('webglcontextlost', onContextLost)
    }
  }, [open, glMounted])

  const triggerWave = () => {
    store.feel('delighted', { over: 0.2, hold: 1.6 })
    store.hands('wave', { hold: 1.6 })
  }

  return (
    <Dialog open={open} onClose={onClose} title="Customize your mascot" bare>
      <div className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col">
        {/* Clean borderless header (no top divider line) */}
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0">
            <h2 className="font-display text-2xl leading-tight text-foreground">
              Customize your mascot
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              Changes apply everywhere — Home, notes, sidebar, and live tutor.
            </p>
          </div>
          <button type="button" onClick={onClose} className={iconButton} aria-label="Close">
            <AppIcon name="close" className="size-5" />
          </button>
        </header>

        {/* Pinned Live Preview Stage (always stays visible while scrolling controls below) */}
        <div className="shrink-0 px-5 pb-3">
          <div className="relative flex flex-col items-center justify-center py-3">
            <button
              type="button"
              onClick={triggerWave}
              aria-label="Wave mascot preview"
              className="grid size-40 cursor-pointer place-items-center bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button"
            >
              <div
                ref={previewRef}
                className={`relative h-full w-full transition-transform duration-300 ${
                  form === 'ball' ? 'scale-125' : 'scale-100'
                }`}
              >
                <svg
                  viewBox="0 0 160 160"
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 h-full w-full p-3 transition-opacity duration-200 ${
                    canvasReady ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <defs>
                    <linearGradient id="customizer-mascot-fallback-grad" x1="25%" y1="10%" x2="75%" y2="95%">
                      <stop offset="0%" stopColor={stops[0]} />
                      <stop offset="52%" stopColor={stops[1]} />
                      <stop offset="100%" stopColor={stops[2]} />
                    </linearGradient>
                  </defs>
                  <rect x="26" y="28" width="108" height="104" rx="52" fill="url(#customizer-mascot-fallback-grad)" />
                  <rect x="52" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
                  <rect x="94" y="72" width="14" height="7" rx="3.5" fill="#FFFFFF" />
                  <path d="M 62 94 Q 80 108 98 94" fill="none" stroke="#FFFFFF" strokeWidth="6.5" strokeLinecap="round" />
                </svg>
                {glMounted ? (
                  <Incantly
                    incantly={store}
                    framing={form === 'ball' ? 'face' : 'bust'}
                    look={mascotLookProp(config.style)}
                    lookAmount={config.lookAmount}
                    lookSize={config.lookSize}
                    className={`relative z-10 h-full w-full transition-opacity duration-200 ${
                      canvasReady ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                ) : null}
              </div>
            </button>
            <div className="mt-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setForm('figure')}
                aria-pressed={form === 'figure'}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  form === 'figure'
                    ? 'bg-button/15 text-button'
                    : 'text-muted hover:bg-foreground/[0.06] hover:text-foreground'
                }`}
              >
                Figure
              </button>
              <button
                type="button"
                onClick={() => setForm('ball')}
                aria-pressed={form === 'ball'}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  form === 'ball'
                    ? 'bg-button/15 text-button'
                    : 'text-muted hover:bg-foreground/[0.06] hover:text-foreground'
                }`}
              >
                Ball
              </button>
              <button
                type="button"
                onClick={triggerWave}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
              >
                Wave
              </button>
            </div>
          </div>
        </div>

        {/* Independently scrollable customization controls */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-4 pt-1">
          {/* 6 Curated Styles */}
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Style (6)
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {MASCOT_STYLES.map((style) => {
                const active = config.style === style.id
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ style: style.id })}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-button bg-button/12 text-button'
                        : 'border-default bg-raised text-foreground hover:bg-surface'
                    }`}
                  >
                    {style.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Colors */}
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Color
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {MASCOT_PALETTES.map((p) => {
                const active = !config.customColor && config.palette === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={p.label}
                    aria-pressed={active}
                    title={p.label}
                    onClick={() => update({ palette: p.id, customColor: null })}
                    className={`grid size-9 place-items-center rounded-xl transition-all ${
                      active ? 'bg-button/15 ring-2 ring-button' : 'hover:bg-foreground/[0.06]'
                    }`}
                  >
                    <span
                      className="size-6 rounded-full ring-1 ring-foreground/15"
                      style={{
                        background: `linear-gradient(135deg, ${p.stops[0]}, ${p.stops[1]}, ${p.stops[2]})`,
                      }}
                    />
                  </button>
                )
              })}
              <label
                title="Custom color"
                className={`grid size-9 cursor-pointer place-items-center rounded-xl transition-all ${
                  config.customColor ? 'bg-button/15 ring-2 ring-button' : 'hover:bg-foreground/[0.06]'
                }`}
              >
                <span className="sr-only">Custom color</span>
                <span
                  aria-hidden="true"
                  className="relative block size-6 rounded-full ring-1 ring-foreground/15"
                  style={
                    config.customColor
                      ? { backgroundColor: config.customColor }
                      : {
                          background:
                            'conic-gradient(#ef4444, #eab308, #10b981, #3b82f6, #8b5cf6, #ef4444)',
                        }
                  }
                >
                  <span className="absolute -bottom-0.5 -right-0.5 grid size-3 place-items-center rounded-full bg-raised text-[0.55rem] font-bold leading-none text-foreground ring-1 ring-foreground/20">
                    +
                  </span>
                </span>
                <input
                  type="color"
                  value={config.customColor ?? '#56A8FF'}
                  onChange={(e) => update({ customColor: e.target.value })}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Head shape */}
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Head shape
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_HEADS.map((head) => {
                const active = config.head === head.id
                return (
                  <button
                    key={head.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ head: head.id })}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-button bg-button/12 text-button'
                        : 'border-default bg-raised text-foreground hover:bg-surface'
                    }`}
                  >
                    {head.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Body shape */}
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Body shape
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_BODIES.map((body) => {
                const active = config.body === body.id
                const compatible = isBodyAllowedForHead(config.head, body.id)
                return (
                  <button
                    key={body.id}
                    type="button"
                    aria-pressed={active}
                    disabled={!compatible}
                    title={compatible ? body.label : `${body.label} doesn't fit this head shape`}
                    onClick={() => update({ body: body.id })}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                      active
                        ? 'border-button bg-button/12 text-button'
                        : 'border-default bg-raised text-foreground hover:bg-surface'
                    }`}
                  >
                    {body.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Quick Character Presets */}
          <div>
            <p className="mb-2 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
              Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_FIGURES.map((fig) => {
                const active = config.figure === fig.id
                return (
                  <button
                    key={fig.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => update({ figure: fig.id })}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-button bg-button/12 text-button'
                        : 'border-default bg-raised text-foreground hover:bg-surface'
                    }`}
                  >
                    {fig.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Fine-tune sliders */}
          <div className="space-y-3 rounded-xl border border-default bg-surface/50 p-3">
            <label className="block">
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Spikiness</span>
                <span className="font-mono tabular-nums text-muted">
                  {Math.round(config.spikiness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={config.spikiness}
                onChange={(e) => update({ spikiness: Number(e.target.value) })}
                className="h-5 w-full cursor-pointer accent-[var(--ui-button)]"
              />
            </label>

            {config.style !== 'none' ? (
              <>
                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Style strength</span>
                    <span className="font-mono tabular-nums text-muted">
                      {Math.round(config.lookAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={config.lookAmount}
                    onChange={(e) => update({ lookAmount: Number(e.target.value) })}
                    className="h-5 w-full cursor-pointer accent-[var(--ui-button)]"
                  />
                </label>

                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Style scale</span>
                    <span className="font-mono tabular-nums text-muted">
                      {Math.round(config.lookSize * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.05}
                    value={config.lookSize}
                    onChange={(e) => update({ lookSize: Number(e.target.value) })}
                    className="h-5 w-full cursor-pointer accent-[var(--ui-button)]"
                  />
                </label>
              </>
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 flex-wrap justify-end gap-2 px-5 pb-4 pt-2">
          <button type="button" onClick={reset} className={buttonSecondary}>
            Reset
          </button>
          <button type="button" onClick={onClose} className={buttonPrimary}>
            Done
          </button>
        </footer>
      </div>
    </Dialog>
  )
}
