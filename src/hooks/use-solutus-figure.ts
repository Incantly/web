'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createApp, hasClock, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  applyAxisToScript,
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  fitChartViewportIfNeeded,
  parseAxisFromScript,
  parseFigureSlider,
  parseSlidersFromScript,
  resolveFigureMode,
  solutusColorToCss,
  updateSheetCellInScript,
  type AxisFormatDraft,
  type FigureSlider,
} from '@/components/product/workspace/figureModel'
import { useFigureHostOrLocal, type DocumentFigureRecord } from '@/lib/document-editor/figureHost'
import { getFigureScheduler } from '@/lib/document-editor/figureScheduler'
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
  inlineDisplay?: Record<string, unknown> | null
  editable: boolean
  deleteNode: () => void
  updateAttributes: (attrs: Record<string, unknown>) => void
}

function parseInlineFigureRecord(
  figureId: string | null,
  title: string | null,
  caption: string | null,
  display: Record<string, unknown> | null | undefined,
): DocumentFigureRecord | null {
  if (!figureId || !display) return null
  if (typeof display.mode !== 'string' || typeof display.script !== 'string') return null
  return {
    id: figureId,
    noteId: null,
    sdkVersion: '0.1.0',
    mode: display.mode,
    script: display.script,
    height: typeof display.height === 'number' ? clampFigureHeight(display.height) : FIGURE_HEIGHT_DEFAULT,
    axes: typeof display.axes === 'boolean' ? display.axes : true,
    grid: typeof display.grid === 'boolean' ? display.grid : true,
    lockViewport: typeof display.lockViewport === 'boolean' ? display.lockViewport : false,
    layout: display.layout === 'half' ? 'half' : 'full',
    title,
    caption,
    createdAt: '',
    updatedAt: '',
  }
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

const CLOCK_SPEEDS = [0.125, 0.25, 0.5, 1] as const
const DEFAULT_CLOCK_SPEED = 0.5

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
  inlineDisplay,
  editable,
  deleteNode,
  updateAttributes,
}: UseSolutusFigureArgs) {
  const host = useFigureHostOrLocal()
  const noteParams = useNoteParams()
  const instanceId = useId()
  const localRevRef = useRef<number | undefined>(displayRev)

  const inlineRecord = useMemo(
    () => parseInlineFigureRecord(figureId, title, caption, inlineDisplay),
    [figureId, title, caption, inlineDisplay],
  )
  const initialRecord = inlineRecord ?? (figureId ? host.peek?.(figureId) ?? null : null)

  const [loadState, setLoadState] = useState<FigureLoadState>(() =>
    initialRecord && figureId
      ? { status: 'ready', figureId, record: initialRecord }
      : { status: 'loading', figureId },
  )
  const [rawMode, setRawMode] = useState<string>(() => initialRecord?.mode ?? 'figure')
  const [mode, setMode] = useState<AppModeId>(() => resolveFigureMode(initialRecord?.mode ?? 'figure'))
  const [script, setScript] = useState(() => initialRecord?.script ?? '')
  const [draftScript, setDraftScript] = useState(() => initialRecord?.script ?? '')
  const [height, setHeightState] = useState(() =>
    initialRecord ? clampFigureHeight(initialRecord.height) : FIGURE_HEIGHT_DEFAULT,
  )
  const [axes, setAxes] = useState(() => initialRecord?.axes ?? true)
  const [grid, setGrid] = useState(() => initialRecord?.grid ?? true)
  const axesRef = useRef(axes)
  const gridRef = useRef(grid)
  useEffect(() => {
    axesRef.current = axes
    gridRef.current = grid
  }, [axes, grid])
  const [lockViewport, setLockViewport] = useState(() => initialRecord?.lockViewport ?? false)
  const [layout, setLayoutState] = useState<'full' | 'half'>(() =>
    initialRecord?.layout === 'half' ? 'half' : 'full',
  )
  const [transparentBg, setTransparentBg] = useState<boolean>(() =>
    Boolean(inlineDisplay && typeof inlineDisplay.transparentBg === 'boolean' ? inlineDisplay.transparentBg : false),
  )
  const [sliderOverrides, setSliderOverrides] = useState<Record<string, number>>({})
  const [renderError, setRenderError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiBusyMode, setAiBusyMode] = useState<'none' | 'edit' | 'sliders' | 'both'>('none')
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(DEFAULT_CLOCK_SPEED)
  const playbackSpeedRef = useRef<number>(DEFAULT_CLOCK_SPEED)
  useEffect(() => {
    playbackSpeedRef.current = playbackSpeed
  }, [playbackSpeed])
  const [runVersion, setRunVersion] = useState(0)

  const mountRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)
  const [schedulerMounted, setSchedulerMounted] = useState(false)
  const schedulerMountedRef = useRef(false)
  const [frozenSnapshot, setFrozenSnapshot] = useState<string | null>(null)
  const pausedBySchedulerRef = useRef(false)
  const isControlsOnly = rawMode === 'controls'

  const applyRecord = useCallback((id: string, record: DocumentFigureRecord) => {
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
  }, [])

  const startLoad = useCallback((id: string) => {
    let cancelled = false
    host.load(id).then(
      (record) => {
        if (cancelled) return
        applyRecord(id, record)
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
  }, [host, applyRecord])

  const appliedInlineKeyRef = useRef<string | null>(
    inlineRecord && figureId ? `${figureId}:${displayRev ?? 0}:${inlineRecord.script}` : null,
  )

  useEffect(() => {
    if (!figureId) return
    if (inlineRecord) {
      host.cache?.(inlineRecord)
      const key = `${figureId}:${displayRev ?? 0}:${inlineRecord.script}`
      if (appliedInlineKeyRef.current !== key) {
        appliedInlineKeyRef.current = key
        applyRecord(figureId, inlineRecord)
      }
      return
    }
    // If already hydrated synchronously via host.peek() on initial mount, skip redundant load.
    if (loadState.status === 'ready' && loadState.figureId === figureId) {
      return
    }
    return startLoad(figureId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [figureId, displayRev, inlineRecord, applyRecord, startLoad])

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

  // Register with page-level virtualization & LRU scheduler (handles 5,000+ figures on 4GB RAM devices).
  useEffect(() => {
    if (effectiveLoadState.status !== 'ready' || isControlsOnly) return
    const container = mountRef.current
    if (!container) return
    const scheduler = getFigureScheduler()
    return scheduler.register({
      id: instanceId,
      element: container,
      isMounted: () => schedulerMountedRef.current,
      mount: () => {
        schedulerMountedRef.current = true
        setSchedulerMounted(true)
      },
      evict: () => {
        const canvas = container.querySelector('canvas')
        if (canvas) {
          try {
            const url = canvas.toDataURL('image/webp', 0.8)
            if (url && url.length > 64) setFrozenSnapshot(url)
          } catch {
            // Ignore tainted/unreadable canvas
          }
        }
        appRef.current?.destroy()
        appRef.current = null
        container.replaceChildren()
        schedulerMountedRef.current = false
        setSchedulerMounted(false)
      },
      setVisible: (visible) => {
        const app = appRef.current
        if (!app) return
        if (!visible && app.clock.playing) {
          pausedBySchedulerRef.current = true
          app.clock.pause()
        } else if (visible && pausedBySchedulerRef.current) {
          pausedBySchedulerRef.current = false
          app.clock.play()
        }
      },
    })
  }, [effectiveLoadState.status, isControlsOnly, instanceId])

  // Live Solutus canvas mode: mounts `@incantly/sdk` ONLY while admitted by the scheduler.
  useEffect(() => {
    if (effectiveLoadState.status !== 'ready' || isControlsOnly || !schedulerMounted) return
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
        axes: axesRef.current,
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
          app.view.setGrid(gridRef.current)
          fitChartViewportIfNeeded(app)
          if (/^\s*@clock\b/m.test(script)) {
            app.clock.setSpeed(playbackSpeedRef.current)
          }
        } else {
          app.view.setGrid(gridRef.current)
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
  }, [effectiveLoadState.status, isControlsOnly, schedulerMounted, mode, script, height, lockViewport, noteParams, instanceId, runVersion])

  useEffect(() => {
    if (!figureId || displayRev === undefined || displayRev === localRevRef.current) return
    localRevRef.current = displayRev
    if (inlineRecord) return
    return startLoad(figureId)
  }, [figureId, displayRev, inlineRecord, startLoad])

  useEffect(() => {
    if (!figureId || typeof window === 'undefined') return
    const onAiBusy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ figureId?: string; busy?: boolean; mode?: 'edit' | 'sliders' | 'both' }>).detail
      if (!detail) return
      if (!detail.figureId || detail.figureId === figureId) {
        const nextBusy = Boolean(detail.busy)
        setAiBusy(nextBusy)
        if (!nextBusy) {
          setAiBusyMode('none')
          startLoad(figureId)
        } else if (detail.mode) {
          const incoming = detail.mode
          setAiBusyMode((current) => {
            if (incoming === 'both') return 'both'
            if (current === 'none') return incoming
            if (current !== incoming) return 'both'
            return current
          })
        } else {
          // Generic TOOL_STARTED without explicit mode: only default to 'edit' if not already active
          setAiBusyMode((current) => (current === 'none' ? 'edit' : current))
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
    transparentBg?: boolean
  }) => {
    if (!figureId || !editable) return
    setSaving(true)
    setRenderError(null)
    try {
      const nextRev = Date.now()
      const nextScript = patch.script ?? script
      localRevRef.current = nextRev
      appliedInlineKeyRef.current = `${figureId}:${nextRev}:${nextScript}`
      // Save directly into the note's inline TipTap/canonical JSON (instant + live Yjs sync)
      updateAttributes({
        spec: {
          rev: nextRev,
          mode: rawMode,
          script: nextScript,
          height: patch.height !== undefined ? clampFigureHeight(patch.height) : height,
          axes: patch.axes ?? axes,
          grid: patch.grid ?? grid,
          lockViewport: patch.lockViewport ?? lockViewport,
          layout: patch.layout ?? layout,
          transparentBg: patch.transparentBg ?? transparentBg,
        },
      })
      // Dual-write to legacy figures store during migration (non-blocking)
      const { transparentBg: _omitBg, ...legacyPatch } = patch
      void _omitBg
      if (Object.keys(legacyPatch).length > 0) {
        void host.update(figureId, legacyPatch).catch(() => undefined)
      }
    } catch (error: unknown) {
      setRenderError(host.describeError?.(error) ?? 'Could not save figure changes.')
    } finally {
      setSaving(false)
    }
  }, [figureId, editable, host, updateAttributes, rawMode, script, height, axes, grid, lockViewport, layout, transparentBg])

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

  const toggleTransparentBg = useCallback(() => {
    const next = !transparentBg
    setTransparentBg(next)
    if (editable) void persistPatch({ transparentBg: next })
  }, [transparentBg, editable, persistPatch])

  const toggleGrid = useCallback(() => {
    if (isControlsOnly) return
    const next = !grid
    gridRef.current = next
    setGrid(next)
    const app = appRef.current
    if (app && !app.destroyed) {
      app.view.setGrid(next)
      if (!fitChartViewportIfNeeded(app)) {
        const screen = (app as unknown as { screen?: { graph?: { redraw?: () => void }; paint?: () => void } }).screen
        screen?.graph?.redraw?.()
        screen?.paint?.()
      }
    }
    if (editable) void persistPatch({ grid: next })
  }, [isControlsOnly, grid, editable, persistPatch])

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
    axesRef.current = nextAxes
    gridRef.current = nextGrid
    setAxes(nextAxes)
    setGrid(nextGrid)
    setLockViewport(nextLock)
    const app = appRef.current
    if (app && !app.destroyed && nextScript === script) {
      app.view.setAxes(nextAxes)
      app.view.setGrid(nextGrid)
      const graph = (app as unknown as { screen?: { graph?: { redraw?: () => void }; paint?: () => void } }).screen
      graph?.graph?.redraw?.()
      graph?.paint?.()
    }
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

  const removeFigure = useCallback(() => {
    if (!editable) return
    // Remove only the document node so Undo (Cmd/Ctrl+Z) can restore the figure
    // without hitting 404 FIGURE_NOT_FOUND; note purge cleans up S3 objects.
    deleteNode()
  }, [editable, deleteNode])

  const is3D = !isControlsOnly && (is3DFigureMode(rawMode) || is3DFigureMode(mode))
  const hasClockAnimation = !isControlsOnly && /^\s*@clock\b/m.test(script)

  const cyclePlaybackSpeed = useCallback(() => {
    setPlaybackSpeed((current) => {
      const idx = CLOCK_SPEEDS.indexOf(current as (typeof CLOCK_SPEEDS)[number])
      const next = CLOCK_SPEEDS[(idx + 1) % CLOCK_SPEEDS.length] ?? DEFAULT_CLOCK_SPEED
      appRef.current?.clock.setSpeed(next)
      return next
    })
  }, [])

  const set3DCameraView = useCallback((view: Camera3DViewId) => {
    if (isControlsOnly) return
    const nextScript = apply3DCameraToScript(script, view)
    if (nextScript === script) return
    setScript(nextScript)
    setDraftScript(nextScript)
    setRunVersion((v) => v + 1)
    if (editable) void persistPatch({ script: nextScript })
  }, [isControlsOnly, script, editable, persistPatch])

  const applySheetCell = useCallback((cellRef: string, nextValue: string) => {
    if (isControlsOnly) return
    const nextScript = updateSheetCellInScript(script, cellRef, nextValue)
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
    mode,
    script,
    axes,
    grid,
    is3D,
    isControlsOnly,
    height,
    layout,
    transparentBg,
    graphStyle,
    xAxisDraft,
    yAxisDraft,
    sliders,
    renderError,
    draftScript,
    setDraftScript,
    saving,
    aiBusy,
    aiBusyMode,
    hasClockAnimation,
    playbackSpeed,
    cyclePlaybackSpeed,
    schedulerMounted,
    frozenSnapshot,
    updateSlider,
    runScript,
    saveScript,
    applyScript,
    applySheetCell,
    handleScriptKeyDown,
    setHeight,
    toggleLayout,
    toggleTransparentBg,
    toggleGrid,
    setGraphStyle,
    setAxisFormat,
    set3DCameraView,
    removeFigure,
    retryLoad,
  }
}
