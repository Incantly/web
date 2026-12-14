'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createApp, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  parseFigureSlider,
  resolveFigureMode,
  type FigureSlider,
} from '@/components/product/workspace/figureModel'
import { useFigureHostOrLocal, type DocumentFigureRecord } from '../figureHost'

const strAttr = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

type LoadState =
  | { status: 'loading'; figureId: string | null }
  | { status: 'ready'; figureId: string; record: DocumentFigureRecord }
  | { status: 'error'; figureId: string | null; message: string }

function collectSliders(app: MountedApp): FigureSlider[] {
  const sliders: FigureSlider[] = []
  for (const item of app.list()) {
    if (item.type !== 'Number' || !item.free) continue
    const detail = app.get(item.name)
    if (!detail || !('definition' in detail)) continue
    const parsed = parseFigureSlider(item.name, detail.definition, detail.value)
    if (parsed) sliders.push(parsed)
  }
  return sliders
}

function formatSliderValue(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

export function SolutusFigureView({ node, selected }: ReactNodeViewProps) {
  const host = useFigureHostOrLocal()
  const figureId = strAttr(node.attrs.figureId)
  const caption = strAttr(node.attrs.description)

  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading', figureId })
  const [mode, setMode] = useState<AppModeId>('figure')
  const [script, setScript] = useState('')
  const [height, setHeight] = useState(FIGURE_HEIGHT_DEFAULT)
  const [sliders, setSliders] = useState<FigureSlider[]>([])
  const [renderError, setRenderError] = useState<string | null>(null)

  const mountRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)

  const loadFigure = useCallback((id: string) => {
    const controller = new AbortController()
    setLoadState({ status: 'loading', figureId: id })
    host.load(id, { signal: controller.signal }).then(
      (record) => {
        if (controller.signal.aborted) return
        setMode(resolveFigureMode(record.mode))
        setScript(record.script)
        setHeight(clampFigureHeight(record.height))
        setLoadState({ status: 'ready', figureId: id, record })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        setLoadState({
          status: 'error',
          figureId: id,
          message: host.describeError?.(error) ?? 'This figure could not be loaded.',
        })
      },
    )
    return () => controller.abort()
  }, [host])

  useEffect(() => {
    if (!figureId) {
      setLoadState({ status: 'error', figureId: null, message: 'Missing figure reference.' })
      return
    }
    return loadFigure(figureId)
  }, [figureId, loadFigure])

  useEffect(() => {
    if (loadState.status !== 'ready') return
    const container = mountRef.current
    if (!container) return

    appRef.current?.destroy()
    appRef.current = null
    container.replaceChildren()

    let cancelled = false
    let mounted: MountedApp | null = null
    setRenderError(null)
    void createApp({
      container,
      mode,
      size: { width: 'fill', height },
      ui: {
        fileFeatures: false,
        menu: false,
        undoRedo: false,
        resetButton: false,
        zoomButtons: false,
        clockBar: true,
        dragPoints: true,
        panAndZoom: true,
        borderColor: 'none',
      },
    }).then(
      (app) => {
        if (cancelled) {
          app.destroy()
          return
        }
        mounted = app
        appRef.current = app
        if (script.trim()) {
          const results = app.run(script)
          const firstError = results.find((item) => !item.ok)
          if (firstError && !firstError.ok) {
            setRenderError(firstError.message)
          }
        }
        app.screen.paint()
        setSliders(collectSliders(app))
      },
      () => {
        if (!cancelled) setRenderError('Could not render this figure.')
      },
    )

    return () => {
      cancelled = true
      mounted?.destroy()
      if (mounted && appRef.current === mounted) appRef.current = null
    }
  }, [loadState.status, mode, script, height])

  const handleSliderChange = (slider: FigureSlider, nextValue: number) => {
    setSliders((current) =>
      current.map((item) => (item.name === slider.name ? { ...item, value: nextValue } : item)),
    )
    const app = appRef.current
    if (!app) return
    app.run(`${slider.name} = ${nextValue} in ${slider.min}..${slider.max}`)
    app.screen.paint()
  }

  return (
    <NodeViewWrapper
      as="figure"
      data-incantly-figure=""
      data-incantly-node="figure"
      data-selected={selected ? 'true' : undefined}
      contentEditable={false}
      className="incantly-figure-view"
    >
      {loadState.status === 'loading' ? (
        <div className="incantly-figure-view__state" style={{ minHeight: height }}>
          Loading figure…
        </div>
      ) : loadState.status === 'error' ? (
        <div className="incantly-figure-view__state" style={{ minHeight: 160 }}>
          <span>{loadState.message}</span>
          {figureId ? (
            <button
              type="button"
              className="incantly-figure-view__btn"
              onClick={() => { void loadFigure(figureId) }}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : (
        <div
          ref={mountRef}
          className="incantly-figure-view__stage"
          style={{ minHeight: height }}
          onMouseDown={(event) => event.stopPropagation()}
        />
      )}

      {sliders.length > 0 ? (
        <div
          className="incantly-figure-view__sliders"
          onMouseDown={(event) => event.stopPropagation()}
        >
          {sliders.map((slider) => (
            <label key={slider.name} className="incantly-figure-view__slider">
              <span className="incantly-figure-view__slider-head">
                <span className="incantly-figure-view__slider-name">{slider.name}</span>
                <span className="incantly-figure-view__slider-value">{formatSliderValue(slider.value)}</span>
              </span>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={slider.value}
                onChange={(event) => handleSliderChange(slider, Number(event.target.value))}
                className="incantly-figure-view__range"
              />
            </label>
          ))}
        </div>
      ) : null}

      {renderError ? <div className="incantly-figure-view__error-bar">{renderError}</div> : null}
      {caption ? <figcaption className="incantly-figure-view__caption">{caption}</figcaption> : null}
    </NodeViewWrapper>
  )
}
