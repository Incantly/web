'use client'

import { useEffect, useRef, useState } from 'react'
import { createApp, hasClock, type MountedApp } from '@incantly/sdk'
import { AppIcon } from '../../product/AppIcon'
import { sceneConfigs, type VisualKind } from './scenes'

export type { VisualKind } from './scenes'
export type VisualPhase = 'idle' | 'generating' | 'live'
export type VisualState = {
  phase: VisualPhase
  playing: boolean
  param: number | null
}

/** A fresh visual state for a scene. */
export const freshVisual = (kind: VisualKind, live: boolean): VisualState => ({
  phase: live ? 'live' : 'idle',
  playing: true,
  param: sceneConfigs[kind].param?.initial ?? null,
})

const presetBtn =
  'inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-md border border-default bg-raised px-2.5 text-xs font-medium text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 aria-pressed:border-[#2B62D9] aria-pressed:bg-[#2B62D9]/10 aria-pressed:text-[#2B62D9]'

export function VizBlock({
  kind,
  state,
  update,
  onVisualize,
  prompt,
}: {
  kind: VisualKind
  state: VisualState
  update: (patch: Partial<VisualState>) => void
  onVisualize: () => void
  prompt: string
}) {
  const config = sceneConfigs[kind]
  const hostRef = useRef<HTMLDivElement>(null)
  const appRef = useRef<MountedApp | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(0)
  const live = state.phase === 'live'

  useEffect(() => {
    if (!live || !hostRef.current) return
    const container = hostRef.current
    appRef.current?.destroy()
    appRef.current = null
    container.replaceChildren()

    let cancelled = false
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const stageHeight = typeof window !== 'undefined' && window.innerWidth < 640 ? 280 : 380

    void createApp({
      container,
      mode: config.mode,
      size: { width: 'fill', height: stageHeight },
      ui: {
        fileFeatures: false,
        menu: false,
        undoRedo: false,
        resetButton: false,
        zoomButtons: false,
        clockBar: true,
        autoplay: !reduced && state.playing,
        loop: true,
        dragPoints: true,
        panAndZoom: true,
        borderColor: 'none',
        axes: config.axes,
        grid: config.grid,
      },
    }).then(
      (app) => {
        if (cancelled) {
          app.destroy()
          return
        }
        appRef.current = app
        app.view.keepRatio(config.keepRatio ?? true)
        const results = app.run(config.script)
        const firstErr = results.find((item) => !item.ok)
        setError(firstErr && !firstErr.ok ? firstErr.message : null)
        if (config.param && state.param !== null) {
          app.setValue(config.param.varName, state.param, 'slider')
        }
        if (hasClock(app.figure)) {
          if (!reduced && state.playing) app.clock.play()
          else app.clock.pause()
        }
        setReady((count) => count + 1)
      },
      () => {
        if (!cancelled) setError('Could not load this interactive figure.')
      },
    )

    return () => {
      cancelled = true
      appRef.current?.destroy()
      appRef.current = null
      container.replaceChildren()
    }
    // Re-mount cleanly only when switching scene or entering live phase
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, live])

  // Sync play/pause into the mounted `@incantly/sdk` clock
  useEffect(() => {
    const app = appRef.current
    if (!app || !hasClock(app.figure)) return
    if (state.playing) app.clock.play()
    else app.clock.pause()
  }, [ready, state.playing])

  // Sync interactive parameter into the mounted `@incantly/sdk` figure
  useEffect(() => {
    const app = appRef.current
    if (!app || !config.param || state.param === null) return
    app.setValue(config.param.varName, state.param, 'slider')
  }, [ready, config.param, state.param])

  if (state.phase === 'idle') {
    return (
      <div className="mt-6 flex flex-col gap-3 rounded-xl border border-dashed border-default bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 flex items-start gap-2 text-sm text-muted">
          <AppIcon name="sparkles" className="mt-0.5 size-4 shrink-0 text-foreground" />
          {prompt}
        </p>
        <button
          type="button"
          onClick={onVisualize}
          data-demo="visualize"
          className="gloss-btn gloss-btn--fill inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-button px-4 text-sm font-medium text-inverse hover:bg-button-hover"
        >
          <AppIcon name="sparkles" className="size-4" />
          Visualize
        </button>
      </div>
    )
  }

  return (
    <figure className="incantly-figure-view m-0 mt-6" aria-label={config.label}>
      <div className="incantly-figure-view__frame overflow-hidden rounded-xl border border-default bg-raised">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default/80 bg-surface/60 px-3 py-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <span className="size-1.5 rounded-full bg-[#2B62D9]" aria-hidden="true" />
            {config.modeLabel}
          </span>
          {live && config.param ? (
            <div role="group" aria-label={config.param.label} className="flex flex-wrap items-center gap-1.5">
              {config.param.options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={state.param === option.value}
                  title={option.description}
                  data-demo={`param-${option.value}`}
                  onClick={() => update({ param: option.value })}
                  className={presetBtn}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="relative min-h-[280px] w-full bg-raised sm:min-h-[380px]">
          {state.phase === 'generating' ? (
            <div className="absolute inset-0 grid place-items-center px-4 text-center" role="status">
              <span className="flex items-center gap-2 text-sm text-muted">
                <AppIcon name="sparkles" className="size-4 animate-pulse text-[#2B62D9] motion-reduce:animate-none" />
                Building the visual from this note…
              </span>
            </div>
          ) : (
            <div
              ref={hostRef}
              className="incantly-figure-view__stage min-h-[280px] w-full sm:min-h-[380px]"
              onMouseDown={(event) => event.stopPropagation()}
            />
          )}
          {error ? (
            <div className="incantly-figure-view__error-bar">{error}</div>
          ) : null}
        </div>

        {live && config.param && state.param !== null ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-default/80 bg-surface/40 px-3.5 py-2.5">
            <label className="flex min-w-0 flex-1 items-center gap-3 text-xs font-medium text-muted">
              <span className="shrink-0 whitespace-nowrap">{config.param.label}</span>
              <input
                type="range"
                min={config.param.min}
                max={config.param.max}
                step={config.param.step}
                value={state.param}
                onChange={(event) => update({ param: Number(event.target.value) })}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#2B62D9]"
              />
              <span className="w-10 shrink-0 whitespace-nowrap text-right font-mono text-xs tabular-nums text-foreground">
                {Number(state.param.toFixed(2))}
              </span>
            </label>
          </div>
        ) : null}
      </div>
    </figure>
  )
}
