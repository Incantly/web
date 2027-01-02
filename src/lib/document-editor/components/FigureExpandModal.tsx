'use client'

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { createApp, hasClock, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  fitChartViewportIfNeeded,
  parseSlidersFromScript,
  sheetToCsv,
  type FigureSlider,
  type ParsedFigureSheet,
} from '@/components/product/workspace/figureModel'
import { useNoteParams } from '@/lib/document-editor/noteParams'

function formatSliderValue(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

export interface FigureExpandModalProps {
  open: boolean
  onClose: () => void
  title: string | null
  mode: AppModeId
  rawMode: string
  script: string
  axes: boolean
  grid: boolean
  playbackSpeed: number
  transparentBg?: boolean
  sheetData: ParsedFigureSheet | null
  onEditCell: (cellRef: string, nextValue: string) => void
}

export function FigureExpandModal({
  open,
  onClose,
  title,
  mode,
  rawMode,
  script,
  axes,
  grid,
  playbackSpeed,
  transparentBg = false,
  sheetData,
  onEditCell,
}: FigureExpandModalProps) {
  const noteParams = useNoteParams()
  const modalInstanceId = useId()
  const stageRef = useRef<HTMLDivElement | null>(null)
  const appRef = useRef<MountedApp | null>(null)
  const [sheetTab, setSheetTab] = useState<'grid' | 'csv'>('grid')
  const [copiedCsv, setCopiedCsv] = useState(false)
  const [editingCells, setEditingCells] = useState<Record<string, string>>({})
  const [sliderValues, setSliderValues] = useState<Record<string, number>>({})
  const [stageHeight, setStageHeight] = useState(560)

  const sliders: FigureSlider[] = useMemo(() => {
    const parsed = parseSlidersFromScript(script)
    return parsed.map((s) => {
      if (s.name in sliderValues) return { ...s, value: sliderValues[s.name] }
      const existing = noteParams.get(s.name)
      if (existing && typeof existing.value === 'number') {
        return { ...s, value: existing.value }
      }
      return s
    })
  }, [script, sliderValues, noteParams])

  // Close on Escape and lock body scroll while open
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  // Measure modal viewport height for crisp canvas sizing
  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    const compute = () => {
      const target = Math.max(420, Math.min(720, Math.round(window.innerHeight * 0.74)))
      setStageHeight(target)
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
  }, [open])

  // Mount full-size interactive Solutus canvas inside the modal
  useEffect(() => {
    if (!open) return
    const container = stageRef.current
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
      size: { width: 'fill', height: stageHeight },
      ui: {
        fileFeatures: false,
        menu: false,
        undoRedo: false,
        resetButton: false,
        zoomButtons: true,
        clockBar: true,
        autoplay: true,
        loop: true,
        dragPoints: true,
        panAndZoom: true,
        borderColor: 'none',
        axes,
        grid,
      },
    }).then((app) => {
      if (cancelled) {
        app.destroy()
        return
      }
      mounted = app
      appRef.current = app

      if (script.trim()) {
        app.run(script)
        fitChartViewportIfNeeded(app)
        if (/^\s*@clock\b/m.test(script)) {
          app.clock.setSpeed(playbackSpeed)
        }
      }

      const freeNames = new Set<string>()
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
          const existing = noteParams.get(item.name)
          if (existing && typeof existing.value === 'object' && existing.value !== null) {
            app.setValue(item.name, existing.value, 'drag')
          }
        }
      }

      cleanups.push(
        app.on('drag', (event) => {
          if (event.type !== 'drag' || !event.name) return
          const val = event.value as { x?: number; y?: number; z?: number } | number | undefined
          if (typeof val === 'number') {
            setSliderValues((prev) => ({ ...prev, [event.name!]: val }))
            noteParams.set(event.name, val, modalInstanceId)
          } else if (val && typeof val === 'object' && typeof val.x === 'number' && typeof val.y === 'number') {
            noteParams.set(
              event.name,
              val.z !== undefined ? { x: val.x, y: val.y, z: val.z } : { x: val.x, y: val.y },
              modalInstanceId,
            )
          }
        }),
      )

      let syncingClock = false
      cleanups.push(
        app.on('play', () => {
          if (syncingClock || app.destroyed || !hasClock(app.figure)) return
          noteParams.emitClock('play', app.clock.t, modalInstanceId)
        }),
        app.on('pause', () => {
          if (syncingClock || app.destroyed || !hasClock(app.figure)) return
          noteParams.emitClock('pause', app.clock.t, modalInstanceId)
        }),
        noteParams.subscribeClock((evt) => {
          if (evt.sourceId === modalInstanceId || app.destroyed || !hasClock(app.figure)) return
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
      )

      for (const varName of freeNames) {
        cleanups.push(
          noteParams.subscribe(varName, (param) => {
            if (param.sourceId === modalInstanceId) return
            if (typeof param.value === 'number') {
              setSliderValues((prev) => ({ ...prev, [param.name]: param.value as number }))
            }
            app.setValue(param.name, param.value, 'slider')
            app.screen.paint()
          }),
        )
      }

      app.screen.paint()
    })

    return () => {
      cancelled = true
      for (const off of cleanups) off()
      mounted?.destroy()
      if (mounted && appRef.current === mounted) appRef.current = null
    }
  }, [open, mode, script, axes, grid, stageHeight, playbackSpeed, noteParams, modalInstanceId])

  if (!open || typeof document === 'undefined') return null

  const csvText = sheetData ? sheetToCsv(sheetData) : ''
  const hasLeftPanel = Boolean(sheetData) || sliders.length > 0

  const handleCopyCsv = async () => {
    if (!csvText) return
    try {
      await navigator.clipboard.writeText(csvText)
      setCopiedCsv(true)
      window.setTimeout(() => setCopiedCsv(false), 1600)
    } catch {
      // Ignore clipboard failure
    }
  }

  const handleSliderChange = (slider: FigureSlider, nextVal: number) => {
    setSliderValues((prev) => ({ ...prev, [slider.name]: nextVal }))
    if (appRef.current && !appRef.current.destroyed) {
      appRef.current.setValue(slider.name, nextVal, 'slider')
      appRef.current.screen.paint()
    }
    noteParams.set(slider.name, nextVal, modalInstanceId, {
      min: slider.min,
      max: slider.max,
      step: slider.step,
      color: slider.color,
    })
  }

  const commitCell = (ref: string, rawFallback: string) => {
    const draft = editingCells[ref]
    if (draft === undefined) return
    setEditingCells((prev) => {
      const next = { ...prev }
      delete next[ref]
      return next
    })
    if (draft.trim() !== rawFallback.trim()) {
      onEditCell(ref, draft)
    }
  }

  return createPortal(
    <div
      className="incantly-figure-modal__backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title ? `Expanded figure: ${title}` : 'Expanded figure'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="incantly-figure-modal__dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="incantly-figure-modal__header">
          <div className="flex min-w-0 items-center gap-2.5">
            <h2 className="truncate text-sm font-semibold text-[var(--ui-text)]">
              {title || (rawMode === 'graphing3d' ? '3D Interactive Figure' : 'Interactive Figure')}
            </h2>
            <span className="incantly-figure-modal__badge">
              {rawMode === 'classic'
                ? 'Data & Stats'
                : rawMode === 'probability'
                  ? 'Probability'
                  : rawMode === 'graphing3d'
                    ? '3D'
                    : 'Interactive'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {sheetData ? (
              <button
                type="button"
                className="incantly-figure-modal__action-btn"
                onClick={handleCopyCsv}
              >
                {copiedCsv ? 'Copied CSV' : 'Copy CSV'}
              </button>
            ) : null}
            <button
              type="button"
              className="incantly-figure-modal__close-btn"
              aria-label="Close expanded figure"
              onClick={onClose}
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.75} className="size-4">
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="incantly-figure-modal__body">
          {hasLeftPanel ? (
            <aside className="incantly-document-editor incantly-figure-modal__sidebar">
              {sheetData ? (
                <div className="incantly-figure-modal__sheet-section">
                  <div className="incantly-figure-modal__sheet-bar">
                    <div className="incantly-figure-view__segmented" role="tablist" aria-label="Data view">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sheetTab === 'grid'}
                        data-active={sheetTab === 'grid' ? 'true' : undefined}
                        className="incantly-figure-view__seg-btn"
                        onClick={() => setSheetTab('grid')}
                      >
                        Table
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={sheetTab === 'csv'}
                        data-active={sheetTab === 'csv' ? 'true' : undefined}
                        className="incantly-figure-view__seg-btn"
                        onClick={() => setSheetTab('csv')}
                      >
                        CSV
                      </button>
                    </div>
                    {sheetData.isSheetNative ? (
                      <span className="text-[11px] text-[var(--ui-text-muted)]">Live cells</span>
                    ) : null}
                  </div>

                  {sheetTab === 'grid' ? (
                    <div className="incantly-figure-view__table-wrap">
                      <table className="incantly-figure-view__table">
                        <thead>
                          <tr>
                            <th className="incantly-figure-view__th-row">#</th>
                            {sheetData.columns.map((col) => (
                              <th key={col}>{col}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sheetData.rows.map((r) => (
                            <tr key={r}>
                              <td className="incantly-figure-view__td-row">{r}</td>
                              {sheetData.columns.map((col) => {
                                const key = sheetData.isSheetNative ? `${col}${r}` : `${col}:${r}`
                                const cell = sheetData.cells[key]
                                const raw = cell?.raw ?? ''
                                const val = key in editingCells ? editingCells[key] : raw
                                return (
                                  <td key={key}>
                                    {sheetData.isSheetNative ? (
                                      <input
                                        type="text"
                                        aria-label={`Cell ${key}`}
                                        className="incantly-figure-view__cell-input"
                                        value={val}
                                        onChange={(e) =>
                                          setEditingCells((prev) => ({ ...prev, [key]: e.target.value }))
                                        }
                                        onBlur={() => commitCell(key, raw)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.currentTarget.blur()
                                          }
                                        }}
                                      />
                                    ) : (
                                      <span className="incantly-figure-view__cell-readonly">{raw}</span>
                                    )}
                                  </td>
                                )
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <pre className="incantly-figure-view__csv-pre">{csvText}</pre>
                  )}
                </div>
              ) : null}

              {sliders.length > 0 ? (
                <div className="incantly-figure-modal__sliders-section">
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--ui-text-muted)]">
                    Controls
                  </div>
                  <div className="flex flex-col gap-3">
                    {sliders.map((slider) => {
                      const sliderStyle = slider.color
                        ? ({ '--incantly-slider-color': slider.color } as CSSProperties)
                        : undefined
                      return (
                        <label key={slider.name} className="incantly-figure-view__slider" style={sliderStyle}>
                          <span className="incantly-figure-view__slider-head">
                            <span className="incantly-figure-view__slider-label">
                              {slider.color ? (
                                <span className="incantly-figure-view__slider-dot" aria-hidden="true" />
                              ) : null}
                              {slider.label ? (
                                <>
                                  <span className="incantly-figure-view__slider-title">{slider.label}</span>
                                  {!slider.label.toLowerCase().includes(`(${slider.name.toLowerCase()})`) ? (
                                    <span className="incantly-figure-view__slider-name">({slider.name})</span>
                                  ) : null}
                                </>
                              ) : (
                                <span className="incantly-figure-view__slider-name">{slider.name}</span>
                              )}
                            </span>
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
                            onChange={(e) => handleSliderChange(slider, Number(e.target.value))}
                            className="incantly-figure-view__range"
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </aside>
          ) : null}

          <div
            className="incantly-figure-modal__stage-wrap"
            data-transparent-bg={transparentBg ? 'true' : undefined}
          >
            <div
              ref={stageRef}
              className="incantly-figure-modal__stage"
              style={{ minHeight: stageHeight }}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
