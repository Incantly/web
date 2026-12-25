'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createApp, hasClock, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  applyAxisToScript,
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  normalizeFigurePrompt,
  parseAxisFromScript,
  parseFigureSlider,
  parseSlidersFromScript,
  resolveFigureMode,
  solutusColorToCss,
  type AxisFormatDraft,
  type FigureSlider,
} from '@/components/product/workspace/figureModel'
import { useFigureHostOrLocal, type DocumentFigureRecord } from '@/lib/document-editor/figureHost'
import { useNoteParams } from '@/lib/document-editor/noteParams'
import { apply3DCameraToScript, is3DFigureMode, type Camera3DViewId } from '@/lib/board-3d-camera'

export type FigureLoadState =
  | { status: 'loading'; figureId: string | null }
  | { status: 'ready'; figureId: string; record: DocumentFigureRecord }
  | { status: 'error'; figureId: string | null; message: string }

export interface UseSolutusFigureArgs {
  figureId: string | null
  title: string | null
  caption: string | null
  displayRev?: number
  editable: boolean
  deleteNode: () => void
  updateAttributes: (attrs: Record<string, unknown>) => void
}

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

/**
 * Owns all Solutus figure behaviour: server load/save, `@incantly/sdk` mount/destroy,
 * bidirectional `NoteParamsStore` sync, Ask AI updates, standalone slider controls, and delete.
 * `SolutusFigureView` only draws from the values and actions returned here.
 */
export function useSolutusFigure({
  figureId,
  title,
  caption,
  displayRev,
  editable,
  deleteNode,
  updateAttributes,
}: UseSolutusFigureArgs) {
  const host = useFigureHostOrLocal()
  const noteParams = useNoteParams()
  const instanceId = useId()
  const canAskAi = editable && typeof host.draw === 'function'
  const localRevRef = useRef<number | undefined>(displayRev)

  const [loadState, setLoadState] = useState<FigureLoadState>({ status: 'loading', figureId })
  const [rawMode, setRawMode] = useState<string>('figure')
  const [mode, setMode] = useState<AppModeId>('figure')
  const [script, setScript] = useState('')
  const [draftScript, setDraftScript] = useState('')
  const [height, setHeightState] = useState(FIGURE_HEIGHT_DEFAULT)
  const [axes, setAxes] = useState(true)
  const [grid, setGrid] = useState(true)
  const [lockViewport, setLockViewport] = useState(false)
  const [layout, setLayoutState] = useState<'full' | 'half'>('full')
  const [sliderOverrides, setSliderOverrides] = useState<Record<string, number>>({})
  const [renderError, setRenderError] = useState<string | null>(null)
  const [aiPrompt, setAiPrompt] = useState('')
  const [saving, setSaving] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [runVersion, setRunVersion] = useState(0)

  const mountRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)
  const isControlsOnly = rawMode === 'controls'

  const startLoad = useCallback((id: string) => {
    let cancelled = false
    host.load(id).then(
      (record) => {
        if (cancelled) return
        setRawMode(record.mode)
        setMode(resolveFigureMode(record.mode))
        setScript(record.script)
        setDraftScript(record.script)
        setHeightState(clampFigureHeight(record.height))
        setAxes(record.axes ?? true)
        setGrid(record.grid ?? true)
        setLockViewport(record.lockViewport ?? false)
        setLayoutState(record.layout === 'half' ? 'half' : 'full')
        setSliderOverrides({})
        setRunVersion((v) => v + 1)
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
    if (!figureId) return
    return startLoad(figureId)
  }, [figureId, startLoad])

  const effectiveLoadState: FigureLoadState = !figureId
    ? { status: 'error', figureId: null, message: 'Missing figure reference.' }
    : loadState.figureId === figureId
      ? loadState
      : { status: 'loading', figureId }

  const baseControlSliders = useMemo(
    () => (effectiveLoadState.status === 'ready' && isControlsOnly ? parseSlidersFromScript(script) : []),
    [effectiveLoadState.status, isControlsOnly, script],
  )

  const sliders = useMemo(
    () => baseControlSliders.map((s) => (s.name in sliderOverrides ? { ...s, value: sliderOverrides[s.name] } : s)),
    [baseControlSliders, sliderOverrides],
  )

  // Standalone slider controls mode (`mode === 'controls'`): register into NoteParamsStore and subscribe to external updates.
  useEffect(() => {
    if (effectiveLoadState.status !== 'ready' || !isControlsOnly || baseControlSliders.length === 0) return
    for (const slider of baseControlSliders) {
      noteParams.register({
        name: slider.name,
        value: slider.value,
        min: slider.min,
        max: slider.max,
        step: slider.step,
        color: slider.color,
        sourceId: instanceId,
      })
    }

    const unsubscribers = baseControlSliders.map((slider) =>
      noteParams.subscribe(slider.name, (param) => {
        if (param.sourceId === instanceId || typeof param.value !== 'number') return
        setSliderOverrides((prev) => ({ ...prev, [param.name]: param.value as number }))
      }),
    )
    return () => {
      for (const off of unsubscribers) off()
    }
  }, [effectiveLoadState.status, isControlsOnly, baseControlSliders, noteParams, instanceId])

  // Live Solutus canvas mode: mounts `@incantly/sdk` (no sliders inside graph) and syncs bidirectionally with NoteParamsStore.
  useEffect(() => {
    if (effectiveLoadState.status !== 'ready' || isControlsOnly) return
    const container = mountRef.current
    if (!container) return

    appRef.current?.destroy()
    appRef.current = null
    container.replaceChildren()

    let cancelled = false
    let mounted: MountedApp | null = null
    const cleanups: Array<() => void> = []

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
        autoplay: true,
        loop: true,
        dragPoints: true,
        panAndZoom: false,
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
          setRenderError(firstError && !firstError.ok ? firstError.message : null)
        } else {
          setRenderError(null)
        }

        const localSliders = collectSliders(app)
        const freeNames = new Set<string>()

        for (const slider of localSliders) {
          freeNames.add(slider.name)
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
          }
        }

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

        let syncingClock = false
        cleanups.push(
          app.on('play', () => {
            if (syncingClock || app.destroyed || !hasClock(app.figure)) return
            noteParams.emitClock('play', app.clock.t, instanceId)
          }),
          app.on('pause', () => {
            if (syncingClock || app.destroyed || !hasClock(app.figure)) return
            noteParams.emitClock('pause', app.clock.t, instanceId)
          }),
          noteParams.subscribeClock((evt) => {
            if (evt.sourceId === instanceId || app.destroyed || !hasClock(app.figure)) return
            syncingClock = true
            try {
              if (evt.action === 'pause' && app.clock.playing) {
                app.clock.pause()
                app.clock.seek(evt.t)
              } else if (evt.action === 'play' && !app.clock.playing) {
                app.clock.seek(evt.t)
                app.clock.play()
              } else if (evt.action === 'seek') {
                app.clock.seek(evt.t)
              }
            } finally {
              syncingClock = false
            }
          }),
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
            }),
          )
        }

        app.screen.paint()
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
  }, [effectiveLoadState.status, isControlsOnly, mode, script, height, axes, grid, lockViewport, noteParams, instanceId, runVersion])

  useEffect(() => {
    if (!figureId || displayRev === undefined || displayRev === localRevRef.current) return
    localRevRef.current = displayRev
    return startLoad(figureId)
  }, [figureId, displayRev, startLoad])

  useEffect(() => {
    if (!figureId || typeof window === 'undefined') return
    const onAiBusy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ figureId?: string; busy?: boolean }>).detail
      if (!detail) return
      if (!detail.figureId || detail.figureId === figureId) {
        setAiBusy(Boolean(detail.busy))
        if (!detail.busy) {
          startLoad(figureId)
        }
      }
    }
    const onCollabEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ type?: string; kind?: string; figureId?: string }>).detail
      const kind = detail?.kind ?? detail?.type
      if (kind === 'figure.updated' && detail?.figureId === figureId) {
        startLoad(figureId)
      }
    }
    window.addEventListener('incantly:figure-ai-busy', onAiBusy)
    window.addEventListener('incantly:collab-event', onCollabEvent)
    return () => {
      window.removeEventListener('incantly:figure-ai-busy', onAiBusy)
      window.removeEventListener('incantly:collab-event', onCollabEvent)
    }
  }, [figureId, startLoad])

  const persistPatch = useCallback(async (patch: {
    script?: string
    height?: number
    layout?: 'full' | 'half'
    axes?: boolean
    grid?: boolean
    lockViewport?: boolean
  }) => {
    if (!figureId || !editable) return
    setSaving(true)
    setRenderError(null)
    try {
      await host.update(figureId, patch)
      const nextRev = Date.now()
      localRevRef.current = nextRev
      updateAttributes({ display: { rev: nextRev } })
    } catch (error: unknown) {
      setRenderError(host.describeError?.(error) ?? 'Could not save figure changes.')
    } finally {
      setSaving(false)
    }
  }, [figureId, editable, host, updateAttributes])

  const updateSlider = useCallback((slider: FigureSlider, nextValue: number) => {
    setSliderOverrides((prev) => ({ ...prev, [slider.name]: nextValue }))
    noteParams.set(slider.name, nextValue, instanceId, {
      min: slider.min,
      max: slider.max,
      step: slider.step,
      color: slider.color,
    })
  }, [noteParams, instanceId])

  const runScript = useCallback(() => {
    if (!editable) return
    setScript(draftScript)
    setRunVersion((v) => v + 1)
  }, [editable, draftScript])

  const saveScript = useCallback(() => {
    if (!editable) return
    setScript(draftScript)
    setRunVersion((v) => v + 1)
    void persistPatch({ script: draftScript })
  }, [editable, draftScript, persistPatch])

  const applyScript = saveScript

  const handleScriptKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      applyScript()
    }
  }, [applyScript])

  const setHeight = useCallback((nextHeight: number) => {
    const clamped = clampFigureHeight(nextHeight)
    setHeightState(clamped)
    void persistPatch({ height: clamped })
  }, [persistPatch])

  const toggleLayout = useCallback(() => {
    const nextLayout = layout === 'half' ? 'full' : 'half'
    setLayoutState(nextLayout)
    void persistPatch({ layout: nextLayout })
  }, [layout, persistPatch])

  const graphStyle: 'cartesian' | 'first_quadrant' | 'frameless' = !axes
    ? 'frameless'
    : !grid && lockViewport
      ? 'first_quadrant'
      : 'cartesian'

  const setGraphStyle = useCallback((nextStyle: 'cartesian' | 'first_quadrant' | 'frameless') => {
    if (!editable || isControlsOnly) return
    const nextAxes = nextStyle !== 'frameless'
    const nextGrid = nextStyle === 'cartesian'
    const nextLock = nextStyle !== 'cartesian'
    let nextScript = script
    if (nextStyle === 'first_quadrant' && !/^\s*@view\b/m.test(script)) {
      nextScript = `@view -1 21 -0.5 10\n${script}`
    } else if (nextStyle === 'cartesian' && /^\s*@view\b/m.test(script)) {
      nextScript = script.replace(/^\s*@view[^\n]*\n?/m, '')
    }
    setAxes(nextAxes)
    setGrid(nextGrid)
    setLockViewport(nextLock)
    if (nextScript !== script) {
      setScript(nextScript)
      setDraftScript(nextScript)
      setRunVersion((v) => v + 1)
    }
    void persistPatch({
      axes: nextAxes,
      grid: nextGrid,
      lockViewport: nextLock,
      ...(nextScript !== script ? { script: nextScript } : {}),
    })
  }, [editable, isControlsOnly, script, persistPatch])

  const xAxisDraft = useMemo(() => parseAxisFromScript(script, 'xaxis'), [script])
  const yAxisDraft = useMemo(() => parseAxisFromScript(script, 'yaxis'), [script])

  const setAxisFormat = useCallback((axis: 'xaxis' | 'yaxis', nextDraft: AxisFormatDraft) => {
    if (!editable || isControlsOnly) return
    const nextScript = applyAxisToScript(script, axis, nextDraft)
    if (nextScript === script) return
    setScript(nextScript)
    setDraftScript(nextScript)
    setRunVersion((v) => v + 1)
    void persistPatch({ script: nextScript })
  }, [editable, isControlsOnly, script, persistPatch])

  const submitAskAi = useCallback(async (event: FormEvent<HTMLFormElement>) => {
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
      setHeightState(clampFigureHeight(updated.height))
      if (updated.axes !== undefined) setAxes(updated.axes)
      if (updated.grid !== undefined) setGrid(updated.grid)
      if (updated.lockViewport !== undefined) setLockViewport(updated.lockViewport)
      setRunVersion((v) => v + 1)
      setAiPrompt('')
      const nextRev = Date.now()
      localRevRef.current = nextRev
      updateAttributes({
        ...(updated.title ? { concept: updated.title } : {}),
        ...(updated.caption ? { description: updated.caption } : {}),
        display: { rev: nextRev },
      })
    } catch (error: unknown) {
      setRenderError(host.describeError?.(error) ?? 'Could not update this figure with AI.')
    } finally {
      setDrawing(false)
    }
  }, [canAskAi, figureId, drawing, host, aiPrompt, mode, title, caption, updateAttributes])

  const removeFigure = useCallback(() => {
    if (!editable) return
    // Remove only the document node so Undo (Cmd/Ctrl+Z) can restore the figure
    // without hitting 404 FIGURE_NOT_FOUND; note purge cleans up S3 objects.
    deleteNode()
  }, [editable, deleteNode])

  const is3D = !isControlsOnly && (is3DFigureMode(rawMode) || is3DFigureMode(mode))

  const set3DCameraView = useCallback((view: Camera3DViewId) => {
    if (isControlsOnly) return
    const nextScript = apply3DCameraToScript(script, view)
    if (nextScript === script) return
    setScript(nextScript)
    setDraftScript(nextScript)
    setRunVersion((v) => v + 1)
    if (editable) void persistPatch({ script: nextScript })
  }, [isControlsOnly, script, editable, persistPatch])

  const retryLoad = useCallback(() => {
    if (!figureId) return
    setLoadState({ status: 'loading', figureId })
    void startLoad(figureId)
  }, [figureId, startLoad])

  return {
    mountRef,
    loadState: effectiveLoadState,
    rawMode,
    is3D,
    isControlsOnly,
    canAskAi,
    height,
    layout,
    graphStyle,
    xAxisDraft,
    yAxisDraft,
    sliders,
    renderError,
    draftScript,
    setDraftScript,
    aiPrompt,
    setAiPrompt,
    saving,
    drawing,
    aiBusy,
    updateSlider,
    runScript,
    saveScript,
    applyScript,
    handleScriptKeyDown,
    setHeight,
    toggleLayout,
    setGraphStyle,
    setAxisFormat,
    set3DCameraView,
    submitAskAi,
    removeFigure,
    retryLoad,
  }
}
