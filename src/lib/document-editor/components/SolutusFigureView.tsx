'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import { createApp, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  FIGURE_HEIGHT_PRESETS,
  normalizeFigurePrompt,
  parseFigureSlider,
  parseSlidersFromScript,
  resolveFigureMode,
  solutusColorToCss,
  type FigureSlider,
} from '@/components/product/workspace/figureModel'
import { useFigureHostOrLocal, type DocumentFigureRecord } from '../figureHost'
import { useNoteParams } from '../noteParams'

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
    const color = solutusColorToCss(detail.style?.color)
    const parsed = parseFigureSlider(item.name, detail.definition, detail.value, color)
    if (parsed) sliders.push(parsed)
  }
  return sliders
}

function formatSliderValue(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

export function SolutusFigureView({ node, selected, editor, deleteNode, updateAttributes }: ReactNodeViewProps) {
  const host = useFigureHostOrLocal()
  const noteParams = useNoteParams()
  const instanceId = useId()
  const figureId = strAttr(node.attrs.figureId)
  const title = strAttr(node.attrs.concept)
  const caption = strAttr(node.attrs.description)
  const editable = editor.isEditable
  const canAskAi = editable && typeof host.draw === 'function'

  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading', figureId })
  const [rawMode, setRawMode] = useState<string>('figure')
  const [mode, setMode] = useState<AppModeId>('figure')
  const [script, setScript] = useState('')
  const [draftScript, setDraftScript] = useState('')
  const [height, setHeight] = useState(FIGURE_HEIGHT_DEFAULT)
  const [axes, setAxes] = useState(true)
  const [grid, setGrid] = useState(true)
  const [lockViewport, setLockViewport] = useState(false)
  const [layout, setLayout] = useState<'full' | 'half'>('full')
  const [sliders, setSliders] = useState<FigureSlider[]>([])
  const [renderError, setRenderError] = useState<string | null>(null)
  const [editingOpen, setEditingOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [saving, setSaving] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [runVersion, setRunVersion] = useState(0)

  const mountRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)
  const isControlsOnly = rawMode === 'controls'

  const loadFigure = useCallback((id: string) => {
    let cancelled = false
    setLoadState({ status: 'loading', figureId: id })
    host.load(id).then(
      (record) => {
        if (cancelled) return
        setRawMode(record.mode)
        setMode(resolveFigureMode(record.mode))
        setScript(record.script)
        setDraftScript(record.script)
        setHeight(clampFigureHeight(record.height))
        setAxes(record.axes ?? true)
        setGrid(record.grid ?? true)
        setLockViewport(record.lockViewport ?? false)
        setLayout(record.layout === 'half' ? 'half' : 'full')
        setLoadState({ status: 'ready', figureId: id, record })
      },
      (error: unknown) => {
        if (cancelled) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        setLoadState({
          status: 'error',
          figureId: id,
          message: host.describeError?.(error) ?? 'This figure could not be loaded.',
        })
      },
    )
    return () => { cancelled = true }
  }, [host])

  useEffect(() => {
    if (!figureId) {
      setLoadState({ status: 'error', figureId: null, message: 'Missing figure reference.' })
      return
    }
    return loadFigure(figureId)
  }, [figureId, loadFigure])

  // Standalone slider controls mode (`mode === 'controls'`): no canvas needed, binds directly to NoteParamsStore.
  useEffect(() => {
    if (loadState.status !== 'ready' || !isControlsOnly) return
    const parsed = parseSlidersFromScript(script)
    const synced = parsed.map((slider) => {
      const registered = noteParams.register({
        name: slider.name,
        value: slider.value,
        min: slider.min,
        max: slider.max,
        step: slider.step,
        color: slider.color,
        sourceId: instanceId,
      })
      return typeof registered.value === 'number'
        ? { ...slider, value: registered.value, color: registered.color ?? slider.color }
        : slider
    })
    setSliders(synced)

    const unsubscribers = synced.map((slider) =>
      noteParams.subscribe(slider.name, (param) => {
        if (param.sourceId === instanceId || typeof param.value !== 'number') return
        setSliders((current) =>
          current.map((item) => (item.name === param.name ? { ...item, value: param.value as number } : item)),
        )
      }),
    )
    return () => {
      for (const off of unsubscribers) off()
    }
  }, [loadState.status, isControlsOnly, script, noteParams, instanceId, runVersion])

  // Live Solutus canvas mode: mounts `@incantly/sdk`, syncs bidirectionally with `NoteParamsStore`.
  useEffect(() => {
    if (loadState.status !== 'ready' || isControlsOnly) return
    const container = mountRef.current
    if (!container) return

    appRef.current?.destroy()
    appRef.current = null
    container.replaceChildren()

    let cancelled = false
    let mounted: MountedApp | null = null
    const cleanups: Array<() => void> = []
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
        panAndZoom: !lockViewport,
        borderColor: 'none',
        axes,
        grid,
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

        const localSliders = collectSliders(app)
        const syncedSliders = localSliders.map((slider) => {
          const registered = noteParams.register({
            name: slider.name,
            value: slider.value,
            min: slider.min,
            max: slider.max,
            step: slider.step,
            color: slider.color,
            sourceId: instanceId,
          })
          if (typeof registered.value === 'number' && registered.value !== slider.value) {
            app.setValue(slider.name, registered.value, 'slider')
            return { ...slider, value: registered.value, color: registered.color ?? slider.color }
          }
          return slider
        })

        const freeNames = new Set<string>(syncedSliders.map((s) => s.name))
        for (const item of app.list()) {
          if (!item.free) continue
          if (item.type === 'Number') {
            freeNames.add(item.name)
            const existing = noteParams.get(item.name)
            if (existing && typeof existing.value === 'number') {
              app.setValue(item.name, existing.value, 'slider')
            }
          } else if (item.type === 'Point' || item.type === 'Point3') {
            freeNames.add(item.name)
            const detail = app.get(item.name)
            const val = detail?.value as { x?: number; y?: number; z?: number } | undefined
            if (val && typeof val.x === 'number' && typeof val.y === 'number') {
              const registered = noteParams.register({
                name: item.name,
                value: val.z !== undefined ? { x: val.x, y: val.y, z: val.z } : { x: val.x, y: val.y },
                color: solutusColorToCss(detail?.style?.color),
                sourceId: instanceId,
              })
              if (typeof registered.value === 'object' && registered.value !== null) {
                app.setValue(item.name, registered.value, 'drag')
              }
            }
          }
        }

        cleanups.push(
          app.on('drag', (event) => {
            if (event.type !== 'drag' || !event.name) return
            const val = event.value as { x?: number; y?: number; z?: number } | number | undefined
            if (typeof val === 'number') {
              noteParams.set(event.name, val, instanceId)
            } else if (val && typeof val === 'object' && typeof val.x === 'number' && typeof val.y === 'number') {
              noteParams.set(
                event.name,
                val.z !== undefined ? { x: val.x, y: val.y, z: val.z } : { x: val.x, y: val.y },
                instanceId,
              )
            }
          }),
        )

        for (const varName of freeNames) {
          cleanups.push(
            noteParams.subscribe(varName, (param) => {
              if (param.sourceId === instanceId) return
              app.setValue(param.name, param.value, 'slider')
              app.screen.paint()
              if (typeof param.value === 'number') {
                setSliders((current) =>
                  current.map((s) => (s.name === param.name ? { ...s, value: param.value as number } : s)),
                )
              }
            }),
          )
        }

        app.screen.paint()
        setSliders(syncedSliders)
      },
      () => {
        if (!cancelled) setRenderError('Could not render this figure.')
      },
    )

    return () => {
      cancelled = true
      for (const off of cleanups) off()
      mounted?.destroy()
      if (mounted && appRef.current === mounted) appRef.current = null
    }
  }, [loadState.status, isControlsOnly, mode, script, height, axes, grid, lockViewport, noteParams, instanceId, runVersion])

  const persistPatch = useCallback(async (patch: { script?: string; height?: number; layout?: 'full' | 'half' }) => {
    if (!figureId || !editable) return
    setSaving(true)
    setRenderError(null)
    try {
      await host.update(figureId, patch)
    } catch (error: unknown) {
      setRenderError(host.describeError?.(error) ?? 'Could not save figure changes.')
    } finally {
      setSaving(false)
    }
  }, [figureId, editable, host])

  const handleSliderChange = (slider: FigureSlider, nextValue: number) => {
    setSliders((current) =>
      current.map((item) => (item.name === slider.name ? { ...item, value: nextValue } : item)),
    )
    const app = appRef.current
    if (app) {
      app.setValue(slider.name, nextValue, 'slider')
      app.screen.paint()
    }
    noteParams.set(slider.name, nextValue, instanceId, {
      min: slider.min,
      max: slider.max,
      step: slider.step,
      color: slider.color,
    })
  }

  const handleApplyScript = () => {
    if (!editable) return
    setScript(draftScript)
    setRunVersion((v) => v + 1)
    void persistPatch({ script: draftScript })
  }

  const handleScriptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      handleApplyScript()
    }
  }

  const handleAskAiSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canAskAi || !figureId || drawing || !host.draw) return
    const prompt = normalizeFigurePrompt(aiPrompt)
    if (!prompt) return

    setDrawing(true)
    setRenderError(null)
    try {
      const updated = await host.draw(figureId, { prompt, mode })
      setRawMode(updated.mode)
      setMode(resolveFigureMode(updated.mode))
      setScript(updated.script)
      setDraftScript(updated.script)
      setHeight(clampFigureHeight(updated.height))
      setRunVersion((v) => v + 1)
      setAiPrompt('')
      if (updated.title !== title || updated.caption !== caption) {
        updateAttributes({
          ...(updated.title ? { concept: updated.title } : {}),
          ...(updated.caption ? { description: updated.caption } : {}),
        })
      }
    } catch (error: unknown) {
      setRenderError(host.describeError?.(error) ?? 'Could not update this figure with AI.')
    } finally {
      setDrawing(false)
    }
  }

  const handleDelete = () => {
    if (!editable) return
    deleteNode()
    if (figureId) {
      void host.remove?.(figureId).catch(() => {})
    }
  }

  return (
    <NodeViewWrapper
      as="figure"
      data-incantly-figure=""
      data-incantly-node="figure"
      data-layout={layout}
      data-mode={rawMode}
      data-editing={editingOpen ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      contentEditable={false}
      className="incantly-figure-view"
    >
      {!isControlsOnly ? (
        <div className="incantly-figure-view__frame">
          {editable ? (
            <div
              className="incantly-figure-view__corner-actions"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="incantly-figure-view__corner-btn"
                aria-expanded={editingOpen}
                aria-label={editingOpen ? 'Close figure editor' : 'Edit figure'}
                onClick={() => setEditingOpen((open) => !open)}
              >
                {editingOpen ? 'Done' : 'Edit'}
              </button>
              <button
                type="button"
                className="incantly-figure-view__corner-btn incantly-figure-view__corner-btn--danger"
                aria-label="Delete figure"
                onClick={handleDelete}
              >
                Delete
              </button>
            </div>
          ) : null}

          {loadState.status === 'loading' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: height }}>
              Loading figure…
            </div>
          ) : loadState.status === 'error' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: 120 }}>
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

          {renderError ? <div className="incantly-figure-view__error-bar">{renderError}</div> : null}
        </div>
      ) : editable ? (
        <div
          className="incantly-figure-view__corner-actions"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="incantly-figure-view__corner-btn"
            aria-expanded={editingOpen}
            aria-label={editingOpen ? 'Close figure editor' : 'Edit figure'}
            onClick={() => setEditingOpen((open) => !open)}
          >
            {editingOpen ? 'Done' : 'Edit'}
          </button>
          <button
            type="button"
            className="incantly-figure-view__corner-btn incantly-figure-view__corner-btn--danger"
            aria-label="Delete figure"
            onClick={handleDelete}
          >
            Delete
          </button>
        </div>
      ) : null}

      {sliders.length > 0 ? (
        <div
          className="incantly-figure-view__sliders"
          onMouseDown={(event) => event.stopPropagation()}
        >
          {sliders.map((slider) => {
            const sliderStyle = slider.color
              ? ({ '--incantly-slider-color': slider.color } as CSSProperties)
              : undefined
            return (
              <label key={slider.name} className="incantly-figure-view__slider" style={sliderStyle}>
                <span className="incantly-figure-view__slider-head">
                  <span className="incantly-figure-view__slider-name">{slider.name}</span>
                  <span className="incantly-figure-view__slider-value" data-colored={slider.color ? 'true' : undefined}>
                    {formatSliderValue(slider.value)}
                  </span>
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
            )
          })}
        </div>
      ) : null}

      {editingOpen && editable && loadState.status === 'ready' ? (
        <div
          className="incantly-figure-view__drawer"
          onMouseDown={(event) => event.stopPropagation()}
        >
          {canAskAi && !isControlsOnly ? (
            <form className="incantly-figure-view__ai" onSubmit={handleAskAiSubmit}>
              <input
                type="text"
                value={aiPrompt}
                onChange={(event) => setAiPrompt(event.target.value)}
                disabled={drawing}
                aria-label="Ask AI to edit this figure"
                placeholder="Ask AI to change this figure…"
                className="incantly-figure-view__ai-input"
              />
              <button
                type="submit"
                disabled={drawing || !aiPrompt.trim()}
                className="incantly-figure-view__btn incantly-figure-view__btn--primary"
              >
                {drawing ? 'Drawing…' : 'Apply AI'}
              </button>
            </form>
          ) : null}

          <div className="incantly-figure-view__code">
            <textarea
              value={draftScript}
              onChange={(event) => setDraftScript(event.target.value)}
              onKeyDown={handleScriptKeyDown}
              rows={4}
              spellCheck={false}
              aria-label="Solutus figure script"
              className="incantly-figure-view__textarea"
            />
            <div className="incantly-figure-view__code-actions">
              <div className="incantly-figure-view__sizes" role="group" aria-label="Figure size and width">
                {!isControlsOnly ? FIGURE_HEIGHT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="incantly-figure-view__btn"
                    data-active={height === preset.height ? 'true' : undefined}
                    onClick={() => {
                      setHeight(preset.height)
                      void persistPatch({ height: preset.height })
                    }}
                  >
                    {preset.label}
                  </button>
                )) : null}
                <button
                  type="button"
                  className="incantly-figure-view__btn"
                  data-active={layout === 'half' ? 'true' : undefined}
                  onClick={() => {
                    const nextLayout = layout === 'half' ? 'full' : 'half'
                    setLayout(nextLayout)
                    void persistPatch({ layout: nextLayout })
                  }}
                >
                  {layout === 'half' ? 'Half width' : 'Full width'}
                </button>
              </div>
              <button
                type="button"
                disabled={saving}
                className="incantly-figure-view__btn incantly-figure-view__btn--primary"
                onClick={handleApplyScript}
              >
                {saving ? 'Saving…' : 'Run & Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isControlsOnly && renderError ? <div className="incantly-figure-view__error-bar">{renderError}</div> : null}
      {caption ? <figcaption className="incantly-figure-view__caption">{caption}</figcaption> : null}
    </NodeViewWrapper>
  )
}
