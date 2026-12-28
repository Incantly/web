'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Incantly, createIncantly, type BodyName, type HeadName } from 'incantly-mascot'
import {
  buildMascotColours,
  DEFAULT_MASCOT_CONFIG,
  MASCOT_PALETTES,
  MASCOT_STYLES,
  mascotLookProp,
  type MascotConfig,
  type MascotPaletteId,
  type MascotStyleId,
} from '@/hooks/use-mascot-customization'
import { MascotSvg, type MascotSvgMood } from '@/components/product/workspace/MascotSvg'

const PRESETS: ReadonlyArray<{ label: string; head: HeadName; body: BodyName }> = [
  { label: 'Classic', head: 'capsule', body: 'slight' },
  { label: 'Round', head: 'orb', body: 'round' },
  { label: 'Block', head: 'block', body: 'square' },
  { label: 'Pebble', head: 'pebble', body: 'shrug' },
  { label: 'Drop', head: 'drop', body: 'bell' },
  { label: 'Acorn', head: 'acorn', body: 'mountain' },
]

const MOODS: ReadonlyArray<{ id: MascotSvgMood; label: string; glFeeling: 'warm' | 'sleepy' | 'curious' | 'delighted' | 'focused' }> = [
  { id: 'idle', label: 'Idle', glFeeling: 'warm' },
  { id: 'sleeping', label: 'Sleeping', glFeeling: 'sleepy' },
  { id: 'curious', label: 'Curious', glFeeling: 'curious' },
  { id: 'happy', label: 'Happy', glFeeling: 'delighted' },
  { id: 'working', label: 'Working', glFeeling: 'focused' },
]

export default function MascotStudioPage() {
  const [mounted, setMounted] = useState(false)
  const [config, setConfig] = useState<MascotConfig>(DEFAULT_MASCOT_CONFIG)
  const [mood, setMood] = useState<MascotSvgMood>('idle')
  const [framing, setFraming] = useState<'bust' | 'face'>('bust')
  const [glMs, setGlMs] = useState<number | null>(null)
  const glWrapRef = useRef<HTMLDivElement>(null)
  const mountStartRef = useRef<number>(0)

  useEffect(() => {
    setMounted(true)
  }, [])

  const store = useMemo(() => {
    if (!mounted) return null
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
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted])

  useEffect(() => {
    if (!mounted) return
    mountStartRef.current = performance.now()
    let raf = 0
    const check = () => {
      const c = glWrapRef.current?.querySelector('canvas')
      if (c && c.width > 0) {
        setGlMs(Math.round(performance.now() - mountStartRef.current))
        return
      }
      raf = requestAnimationFrame(check)
    }
    raf = requestAnimationFrame(check)
    return () => cancelAnimationFrame(raf)
  }, [mounted])

  useEffect(() => {
    if (!store) return
    store.setColours(buildMascotColours(config))
  }, [store, config.palette, config.customColor, config])

  useEffect(() => {
    if (!store) return
    store.character({ head: config.head, body: config.body })
  }, [store, config.head, config.body])

  useEffect(() => {
    if (!store) return
    const m = MOODS.find((x) => x.id === mood) ?? MOODS[0]!
    if (mood === 'working') {
      store.think()
    } else {
      store.idle()
    }
    store.feel(m.glFeeling, { over: 0.2 })
  }, [store, mood])

  return (
    <main className="min-h-screen bg-[#0b0d11] px-6 py-8 text-white">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#7BA7FF]">
              Incantly Mascot Studio
            </p>
            <h1 className="mt-1 font-serif text-3xl font-normal tracking-tight">
              Three.js WebGL vs. 2.5D SVG Comparison
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white/75">
              WebGL: ~200 KB + GPU context ({glMs !== null ? `${glMs}ms` : 'loading…'})
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-medium text-emerald-300">
              2.5D SVG: ~6 KB · 0ms instant
            </span>
          </div>
        </header>

        {/* Side-by-side studio stages */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* LEFT: Three.js WebGL */}
          <section className="flex flex-col items-center rounded-2xl border border-white/10 bg-[#12151c] p-6">
            <div className="flex w-full items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-white/70">
                Three.js (WebGL)
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-white/70">
                Current SDK
              </span>
            </div>
            <div ref={glWrapRef} className="my-6 flex size-64 items-center justify-center">
              {store ? (
                <Incantly
                  incantly={store}
                  framing={framing}
                  look={mascotLookProp(config.style)}
                  lookAmount={config.lookAmount}
                  lookSize={config.lookSize}
                  className="h-full w-full"
                />
              ) : null}
            </div>
            <div className="flex items-center gap-4 text-xs text-white/50">
              <span>Topbar (32px):</span>
              <div className="size-8 rounded-lg bg-white/5 p-0.5">
                {store ? <Incantly incantly={store} framing="face" look={mascotLookProp(config.style)} className="h-full w-full" /> : null}
              </div>
              <span>Chat reply (28px):</span>
              <div className="size-7 rounded-lg bg-white/5 p-0.5">
                {store ? <Incantly incantly={store} framing="face" look={mascotLookProp(config.style)} className="h-full w-full" /> : null}
              </div>
            </div>
          </section>

          {/* RIGHT: 2.5D Volumetric SVG */}
          <section className="flex flex-col items-center rounded-2xl border border-[#2B62D9]/40 bg-[#12151c] p-6 shadow-[0_0_40px_rgba(43,98,217,0.12)]">
            <div className="flex w-full items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-[#7BA7FF]">
                2.5D Volumetric SVG
              </span>
              <span className="rounded-md bg-[#2B62D9]/20 px-2 py-0.5 text-[11px] font-medium text-[#7BA7FF]">
                Zero WebGL · 60fps Parallax
              </span>
            </div>
            <div className="my-6 flex size-64 items-center justify-center">
              <MascotSvg
                config={config}
                framing={framing}
                mood={mood}
                followPointer
                className="h-full w-full"
              />
            </div>
            <div className="flex items-center gap-4 text-xs text-white/50">
              <span>Topbar (32px):</span>
              <div className="size-8 rounded-lg bg-white/5 p-0.5">
                <MascotSvg config={config} framing="face" mood={mood} followPointer className="h-full w-full" />
              </div>
              <span>Chat reply (28px):</span>
              <div className="size-7 rounded-lg bg-white/5 p-0.5">
                <MascotSvg config={config} framing="face" mood={mood} followPointer={false} className="h-full w-full" />
              </div>
            </div>
          </section>
        </div>

        {/* Studio controls */}
        <section className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#12151c] p-5 md:grid-cols-4">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">Palette</p>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, palette: p.id as MascotPaletteId, customColor: null }))}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                    config.palette === p.id ? 'border-[#2B62D9] bg-[#2B62D9]/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: p.stops[0] }} />
                  {p.label.replace('Incantly ', '')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">Shape</p>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, head: p.head, body: p.body }))}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                    config.head === p.head ? 'border-[#2B62D9] bg-[#2B62D9]/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">Mood</p>
            <div className="flex flex-wrap gap-1.5">
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMood(m.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                    mood === m.id ? 'border-[#2B62D9] bg-[#2B62D9]/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">Framing & Style</p>
            <div className="flex flex-wrap gap-1.5">
              {(['bust', 'face'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFraming(f)}
                  className={`rounded-lg border px-2.5 py-1 text-xs capitalize transition ${
                    framing === f ? 'border-[#2B62D9] bg-[#2B62D9]/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {f}
                </button>
              ))}
              {MASCOT_STYLES.slice(0, 3).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, style: s.id as MascotStyleId }))}
                  className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                    config.style === s.id ? 'border-[#2B62D9] bg-[#2B62D9]/20 text-white' : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
