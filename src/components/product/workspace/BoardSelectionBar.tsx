'use client'

import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import katex from 'katex'
import {
  alignShapes,
  copySelection,
  deleteShapes,
  distributeShapes,
  flipShapes,
  groupShapes,
  orderShapes,
  pasteData,
  patchShapes,
  setLocked,
  ungroupShapes,
  type Board,
} from '@incantly/board'
import {
  apply3DCameraToScript,
  is3DFigureMode,
  type Camera3DViewId,
} from '@/lib/board-3d-camera'
import { Camera3DViewStrip } from './Camera3DViewStrip'
import {
  getLatexMeta,
  normalizeLatexForDisplay,
  replaceLatexImageInPlace,
} from '@/lib/board-math'
import { parseSlidersFromScript, type FigureSlider } from './figureModel'
import { BoardToolIcon } from './BoardToolIcon'
import { ActionMenu } from './ui'

const selKey = (active = false, danger = false) =>
  `grid size-9 shrink-0 place-items-center rounded-lg transition-colors motion-reduce:transition-none pointer-coarse:size-11 disabled:cursor-not-allowed disabled:opacity-35 ${
    danger
      ? 'text-foreground hover:bg-danger/10 hover:text-danger'
      : active
        ? 'bg-button/15 text-button'
        : 'text-foreground hover:bg-foreground/[0.06]'
  }`

const Divider = () => <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-foreground/10" />

const PLAIN_NUM_LINE_RE =
  /^\s*([A-Za-z][A-Za-z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)(?:\s+with\b[^#]*)?\s*(?:#\s*(.+))?$/
const FALLBACK_COLORS = ['#2563eb', '#e11d48', '#16a34a', '#9333ea', '#ea580c', '#0891b2']
const FRAME_FILL_SWATCHES = [
  { value: 'none', label: 'No fill' },
  { value: '#ffffff', label: 'White' },
  { value: '#f8fafc', label: 'Slate tint' },
  { value: '#eff6ff', label: 'Blue tint' },
  { value: '#ecfdf5', label: 'Green tint' },
  { value: '#fef3c7', label: 'Amber tint' },
  { value: '#fdf2f8', label: 'Pink tint' },
  { value: '#f5f3ff', label: 'Purple tint' },
  { value: '#18181b', label: 'Dark' },
] as const
const FRAME_STROKE_SWATCHES = [
  { value: '#94a3b8', label: 'Slate' },
  { value: '#1f2430', label: 'Ink' },
  { value: '#2563eb', label: 'Blue' },
  { value: '#16a34a', label: 'Green' },
  { value: '#d97706', label: 'Amber' },
  { value: '#dc2626', label: 'Red' },
  { value: '#9333ea', label: 'Purple' },
  { value: '#0891b2', label: 'Teal' },
] as const

function extractFigureSliders(script: string): FigureSlider[] {
  const explicit = parseSlidersFromScript(script)
  const seen = new Set(explicit.map((s) => s.name))
  const extra: FigureSlider[] = []
  let idx = explicit.length

  for (const line of script.split('\n')) {
    const match = PLAIN_NUM_LINE_RE.exec(line)
    if (!match) continue
    const name = match[1]
    if (seen.has(name)) continue
    const value = Number(match[2])
    if (!Number.isFinite(value)) continue
    seen.add(name)
    const span = Math.max(10, Math.ceil(Math.abs(value) * 2.5))
    const min = value < 0 ? -span : 0
    const max = span
    const step = Number(((max - min) / 100).toPrecision(2)) || 0.1
    const label = match[3]?.trim() || undefined
    extra.push({
      name,
      value,
      min,
      max,
      step,
      color: FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
      ...(label ? { label } : {}),
    })
    idx += 1
  }

  return [...explicit, ...extra]
}

function replaceSliderValueInScript(script: string, name: string, nextValue: number): string {
  const formatted = Number(nextValue.toFixed(3)).toString()
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const lineRe = new RegExp(`^(\\s*${escaped}\\s*=\\s*)(-?\\d+(?:\\.\\d+)?)(.*)$`)
  return script
    .split('\n')
    .map((line) => (lineRe.test(line) ? line.replace(lineRe, `$1${formatted}$3`) : line))
    .join('\n')
}

function formatSliderVal(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

function TipButton({
  label,
  tip,
  active,
  danger,
  disabled,
  pressed,
  onClick,
  children,
}: {
  label: string
  tip: string
  active?: boolean
  danger?: boolean
  disabled?: boolean
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <div className="group/tip relative">
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={selKey(active, danger)}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-default bg-raised px-2 py-1 text-[0.6875rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-100 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
      >
        {tip}
      </span>
    </div>
  )
}

/**
 * Glossy icon-only floating selection bar for Notebooks and Whiteboards.
 * Appears at the bottom center whenever one or more shapes are selected, with
 * instant hover tooltips and a glossy Sliders popover for selected figure cards.
 */
export function BoardSelectionBar({ board }: { board: Board | null }) {
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const [slidersDismissedId, setSlidersDismissedId] = useState<string | null>(null)
  const [editingFormulaId, setEditingFormulaId] = useState<string | null>(null)
  const [formulaDraft, setFormulaDraft] = useState('')
  const [savingFormula, setSavingFormula] = useState(false)
  const [frameColorOpen, setFrameColorOpen] = useState(false)
  const rafRef = useRef(0)

  useEffect(() => {
    if (!board) return
    const scheduleBump = () => {
      if (rafRef.current) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        bump()
      })
    }
    const stopSel = board.core.selection.on(scheduleBump)
    const stopStore = board.core.store.on(() => {
      if (board.core.selection.size > 0) scheduleBump()
    })
    return () => {
      stopSel()
      stopStore()
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [board])

  const previewHtml = useMemo(() => {
    if (!editingFormulaId || !formulaDraft.trim()) return ''
    try {
      return katex.renderToString(normalizeLatexForDisplay(formulaDraft), {
        displayMode: true,
        throwOnError: false,
      })
    } catch {
      return ''
    }
  }, [editingFormulaId, formulaDraft])

  const core = board?.core ?? null
  const ids = core?.selection.ids ?? []
  const records = core
    ? ids.map((id) => core.store.get(id)).filter((r): r is NonNullable<typeof r> => Boolean(r))
    : []
  const singleFigure =
    records.length === 1 && (records[0] as { kind?: string }).kind === 'figure'
      ? (records[0] as {
          id: string
          x: number
          y: number
          props?: { script?: string; mode?: string; w?: number; h?: number }
        })
      : null
  const is3DFigure = Boolean(singleFigure && is3DFigureMode(singleFigure.props?.mode))
  const figureScript = singleFigure?.props?.script ?? ''
  const figureSliders = useMemo(
    () => (figureScript ? extractFigureSliders(figureScript) : []),
    [figureScript],
  )

  if (!board || !core) return null
  if (ids.length === 0) return null

  const frame = () => board.view?.requestFrame()
  // Find a selected KaTeX formula shape (either selected directly or inside a selected group)
  const latexTarget = (() => {
    for (const rec of records) {
      const source = getLatexMeta(rec)
      if (source !== null) return { id: (rec as { id: string }).id, source }
    }
    if (records.length === 1 && (records[0] as { kind?: string }).kind === 'group') {
      const groupId = (records[0] as { id: string }).id
      const pageId = core.pages.current
      if (pageId) {
        for (const shape of core.store.shapesOn(pageId)) {
          if (shape.parent === groupId) {
            const source = getLatexMeta(shape)
            if (source !== null) return { id: shape.id, source }
          }
        }
      }
    }
    return null
  })()

  const formulaEditorOpen = Boolean(latexTarget && editingFormulaId === latexTarget.id)
  const toggleFormulaEditor = () => {
    if (!latexTarget) return
    if (formulaEditorOpen) {
      setEditingFormulaId(null)
    } else {
      setFormulaDraft(latexTarget.source)
      setEditingFormulaId(latexTarget.id)
    }
  }
  const applyFormulaEdit = async () => {
    if (!latexTarget || !formulaDraft.trim() || savingFormula) return
    setSavingFormula(true)
    try {
      const updated = await replaceLatexImageInPlace(board, latexTarget.id, formulaDraft)
      if (updated) {
        setEditingFormulaId(null)
      }
    } finally {
      setSavingFormula(false)
    }
  }
  const allLocked =
    records.length > 0 &&
    records.every((record) => Boolean((record as { locked?: boolean }).locked))
  const frameRecords = records.filter((record) => (record as { kind?: string }).kind === 'frame') as Array<{
    id: string
    props?: { fill?: string; stroke?: string }
  }>
  const allFrames = records.length > 0 && frameRecords.length === records.length
  const activeFrameFill = frameRecords[0]?.props?.fill ?? 'none'
  const activeFrameStroke = frameRecords[0]?.props?.stroke ?? '#94a3b8'
  const canGroup = ids.length >= 2

  const hasSliders = figureSliders.length > 0
  // Auto-open the glossy sliders panel whenever a figure with parameters is selected
  const slidersOpen = hasSliders && slidersDismissedId !== singleFigure?.id
  const toggleSliders = () => {
    if (!singleFigure) return
    setSlidersDismissedId((current) => (current === singleFigure.id ? null : singleFigure.id))
  }

  // Compute screen-space position of the selected figure so sliders & 3D camera bar dock cleanly beside it
  const PANEL_W = 216
  const CAM_BAR_W = 48
  const GAP = 12
  const MARGIN = 12
  let leftSliders: FigureSlider[] = []
  let rightSliders: FigureSlider[] = []
  let leftPos: { left: number; top: number } | null = null
  let rightPos: { left: number; top: number } | null = null
  let camera3DPos: { left: number; top: number } | null = null

  if (singleFigure && core.camera && (slidersOpen || is3DFigure)) {
    const fw = singleFigure.props?.w ?? 460
    const fh = singleFigure.props?.h ?? 320
    const tl = core.camera.toScreen(singleFigure.x, singleFigure.y)
    const br = core.camera.toScreen(singleFigure.x + fw, singleFigure.y + fh)
    const boxW = board.element?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280)
    const boxH = board.element?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720)
    const centerY = Math.max(120, Math.min(boxH - 140, (tl.y + br.y) / 2))

    if (is3DFigure) {
      // Dock vertical 3D camera icons straight down the top-right side of the 3D figure
      const fitsRight = br.x + GAP + CAM_BAR_W <= boxW - MARGIN
      camera3DPos = {
        left: fitsRight
          ? Math.max(MARGIN, Math.min(boxW - CAM_BAR_W - MARGIN, br.x + GAP))
          : Math.max(MARGIN, tl.x - CAM_BAR_W - GAP),
        top: Math.max(56, Math.min(boxH - 220, tl.y)),
      }
    }

    if (slidersOpen) {
      if (is3DFigure) {
        // Keep sliders on the opposite (left) side so the vertical 3D camera strip owns the right side
        leftSliders = figureSliders
        leftPos = {
          left: Math.max(MARGIN, Math.min(boxW - PANEL_W - MARGIN, tl.x - PANEL_W - GAP)),
          top: centerY,
        }
      } else if (figureSliders.length >= 4) {
        const mid = Math.ceil(figureSliders.length / 2)
        leftSliders = figureSliders.slice(0, mid)
        rightSliders = figureSliders.slice(mid)
        leftPos = {
          left: Math.max(MARGIN, Math.min(boxW - PANEL_W - MARGIN, tl.x - PANEL_W - GAP)),
          top: centerY,
        }
        rightPos = {
          left: Math.max(MARGIN, Math.min(boxW - PANEL_W - MARGIN, br.x + GAP)),
          top: centerY,
        }
      } else {
        const fitsRight = br.x + GAP + PANEL_W <= boxW - MARGIN
        const fitsLeft = tl.x - GAP - PANEL_W >= MARGIN
        if (fitsRight || !fitsLeft) {
          rightSliders = figureSliders
          rightPos = {
            left: Math.max(MARGIN, Math.min(boxW - PANEL_W - MARGIN, br.x + GAP)),
            top: centerY,
          }
        } else {
          leftSliders = figureSliders
          leftPos = {
            left: Math.max(MARGIN, tl.x - PANEL_W - GAP),
            top: centerY,
          }
        }
      }
    }
  }

  const set3DCameraView = (view: Camera3DViewId) => {
    if (!singleFigure) return
    const nextScript = apply3DCameraToScript(figureScript, view)
    if (nextScript === figureScript) return
    patchShapes(core, new Map([[singleFigure.id, { props: { script: nextScript } }]]))
    board.view?.figures.activate(singleFigure.id)
    frame()
  }

  const updateFigureSlider = (name: string, nextValue: number) => {
    if (!singleFigure) return
    const nextScript = replaceSliderValueInScript(figureScript, name, nextValue)
    if (nextScript === figureScript) return
    const patches = new Map([[singleFigure.id, { props: { script: nextScript } }]])
    patchShapes(core, patches)
    frame()
  }

  const duplicate = () => {
    const copied = copySelection(core, ids)
    if (!copied.ok) return
    const pasted = pasteData(core, copied.value, undefined)
    if (pasted.ok) core.selection.set(pasted.value)
    frame()
  }

  const group = () => {
    const res = groupShapes(core, ids)
    if (res.ok) core.selection.set(res.value)
    frame()
  }

  const ungroup = () => {
    const res = ungroupShapes(core, ids)
    if (res.ok) core.selection.set(res.value)
    frame()
  }

  const toggleLock = () => {
    setLocked(core, ids)
    frame()
  }

  const flip = (axis: 'x' | 'y') => {
    flipShapes(core, ids, axis)
    frame()
  }

  const order = (how: 'front' | 'back') => {
    orderShapes(core, ids, how)
    frame()
  }

  const remove = () => {
    const going = [...ids]
    core.selection.clear()
    deleteShapes(core, going)
    setSlidersDismissedId(null)
    frame()
  }

  const renderSliderPanel = (
    sliders: FigureSlider[],
    pos: { left: number; top: number },
    side: 'left' | 'right',
  ) => (
    <section
      key={side}
      aria-label={`Figure sliders (${side})`}
      onPointerDown={(event) => event.stopPropagation()}
      style={{ left: pos.left, top: pos.top, width: PANEL_W }}
      className="gloss-panel gloss-pop pointer-events-auto absolute z-20 -translate-y-1/2 rounded-2xl p-3"
    >
      <div className="max-h-64 space-y-2.5 overflow-y-auto pr-0.5">
        {sliders.map((slider) => (
          <label key={slider.name} className="block">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                {slider.color ? (
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: slider.color }}
                  />
                ) : null}
                <span className="truncate">
                  {slider.label ? `${slider.label} (${slider.name})` : slider.name}
                </span>
              </span>
              <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-muted">
                {formatSliderVal(slider.value)}
              </span>
            </div>
            <input
              type="range"
              min={slider.min}
              max={slider.max}
              step={slider.step}
              value={slider.value}
              onChange={(e) => updateFigureSlider(slider.name, Number(e.target.value))}
              className="h-5 w-full cursor-pointer accent-[var(--ui-button)]"
            />
          </label>
        ))}
      </div>
    </section>
  )

  return (
    <>
      {is3DFigure && camera3DPos ? (
        <Camera3DViewStrip
          onSelect={set3DCameraView}
          style={{
            left: 0,
            top: 0,
            transform: `translate3d(${Math.round(camera3DPos.left)}px, ${Math.round(camera3DPos.top)}px, 0)`,
          }}
          className="absolute z-20 will-change-transform"
        />
      ) : null}
      {leftSliders.length > 0 && leftPos ? renderSliderPanel(leftSliders, leftPos, 'left') : null}
      {rightSliders.length > 0 && rightPos ? renderSliderPanel(rightSliders, rightPos, 'right') : null}

      <div
        onPointerDown={(event) => event.stopPropagation()}
        className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2"
      >
        {formulaEditorOpen && latexTarget ? (
          <section
            aria-label="Edit LaTeX formula"
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Escape') {
                setEditingFormulaId(null)
              } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void applyFormulaEdit()
              }
            }}
            className="gloss-panel gloss-pop w-[min(26rem,calc(100vw-2rem))] rounded-2xl p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
                Edit Formula (LaTeX)
              </span>
              <button
                type="button"
                onClick={() => setEditingFormulaId(null)}
                aria-label="Close formula editor"
                className="grid size-6 place-items-center rounded-md text-muted hover:bg-foreground/[0.06] hover:text-foreground"
              >
                ×
              </button>
            </div>
            {previewHtml ? (
              <div
                className="mb-2 max-h-32 overflow-auto rounded-xl border border-default bg-surface/80 px-3 py-2 text-center text-foreground"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : null}
            <textarea
              value={formulaDraft}
              onChange={(event) => setFormulaDraft(event.target.value)}
              rows={3}
              autoFocus
              placeholder="e.g. x(\theta) = (R-r)\cos(\theta) \\ y(\theta) = (R-r)\sin(\theta)"
              className="w-full resize-y rounded-xl border border-default bg-surface px-2.5 py-2 font-mono text-xs text-foreground outline-none focus:border-button"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[0.68rem] text-subtle">⌘↵ to apply</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingFormulaId(null)}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted hover:bg-foreground/[0.06] hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!formulaDraft.trim() || savingFormula}
                  onClick={() => void applyFormulaEdit()}
                  className="gloss-btn gloss-btn--fill rounded-lg px-3 py-1 text-xs font-medium text-inverse disabled:opacity-50"
                >
                  {savingFormula ? 'Updating…' : 'Update formula'}
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {allFrames && frameColorOpen ? (
          <section
            aria-label="Frame colour"
            data-frame-color-popover=""
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Escape') setFrameColorOpen(false)
            }}
            className="gloss-panel gloss-pop w-[15.5rem] rounded-2xl p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-subtle">
                Frame colour
              </span>
              <button
                type="button"
                onClick={() => setFrameColorOpen(false)}
                aria-label="Close frame colour picker"
                className="grid size-6 place-items-center rounded-md text-muted hover:bg-foreground/[0.06] hover:text-foreground"
              >
                ×
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <p className="mb-1 text-[0.68rem] font-medium uppercase tracking-[0.06em] text-subtle">
                  Fill
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  {FRAME_FILL_SWATCHES.map((swatch) => {
                    const chosen = activeFrameFill.toLowerCase() === swatch.value.toLowerCase()
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        aria-label={`Frame fill ${swatch.label}`}
                        aria-pressed={chosen}
                        title={swatch.label}
                        onClick={() => {
                          patchShapes(core, new Map(frameRecords.map((f) => [f.id, { props: { fill: swatch.value } }])))
                          frame()
                        }}
                        className={`grid size-7 place-items-center rounded-lg transition-colors ${chosen ? 'bg-button/15 ring-1 ring-button' : 'hover:bg-foreground/[0.06]'}`}
                      >
                        {swatch.value === 'none' ? (
                          <span aria-hidden="true" className="relative block size-4 overflow-hidden rounded-full bg-raised ring-1 ring-foreground/20">
                            <span className="absolute left-1/2 top-[-2px] h-5 w-px -translate-x-1/2 rotate-45 bg-danger" />
                          </span>
                        ) : (
                          <span aria-hidden="true" className="block size-4 rounded-full ring-1 ring-foreground/20" style={{ backgroundColor: swatch.value }} />
                        )}
                      </button>
                    )
                  })}
                  <label title="Custom fill colour" className="grid size-7 cursor-pointer place-items-center rounded-lg hover:bg-foreground/[0.06]">
                    <span className="sr-only">Custom fill colour</span>
                    <span aria-hidden="true" className="relative block size-4 rounded-full bg-[conic-gradient(#dc2626,#d97706,#2563eb,#16a34a,#dc2626)] ring-1 ring-foreground/20" />
                    <input
                      type="color"
                      defaultValue={activeFrameFill.startsWith('#') ? activeFrameFill : '#eff6ff'}
                      onChange={(e) => {
                        patchShapes(core, new Map(frameRecords.map((f) => [f.id, { props: { fill: e.target.value } }])))
                        frame()
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
              <div>
                <p className="mb-1 text-[0.68rem] font-medium uppercase tracking-[0.06em] text-subtle">
                  Border
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  {FRAME_STROKE_SWATCHES.map((swatch) => {
                    const chosen = activeFrameStroke.toLowerCase() === swatch.value.toLowerCase()
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        aria-label={`Frame border ${swatch.label}`}
                        aria-pressed={chosen}
                        title={swatch.label}
                        onClick={() => {
                          patchShapes(core, new Map(frameRecords.map((f) => [f.id, { props: { stroke: swatch.value } }])))
                          frame()
                        }}
                        className={`grid size-7 place-items-center rounded-lg transition-colors ${chosen ? 'bg-button/15 ring-1 ring-button' : 'hover:bg-foreground/[0.06]'}`}
                      >
                        <span aria-hidden="true" className="block size-4 rounded-full ring-1 ring-foreground/20" style={{ backgroundColor: swatch.value }} />
                      </button>
                    )
                  })}
                  <label title="Custom border colour" className="grid size-7 cursor-pointer place-items-center rounded-lg hover:bg-foreground/[0.06]">
                    <span className="sr-only">Custom border colour</span>
                    <span aria-hidden="true" className="relative block size-4 rounded-full bg-[conic-gradient(#dc2626,#d97706,#2563eb,#16a34a,#dc2626)] ring-1 ring-foreground/20" />
                    <input
                      type="color"
                      defaultValue={activeFrameStroke.startsWith('#') ? activeFrameStroke : '#2563eb'}
                      onChange={(e) => {
                        patchShapes(core, new Map(frameRecords.map((f) => [f.id, { props: { stroke: e.target.value } }])))
                        frame()
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <div
          role="toolbar"
          aria-label="Selection actions"
          className="gloss-panel gloss-pop flex items-center gap-0.5 rounded-2xl p-1"
        >
        {allFrames ? (
          <>
            <TipButton
              label="Frame colour"
              tip={frameColorOpen ? 'Hide frame colour' : 'Change frame colour'}
              active={frameColorOpen}
              pressed={frameColorOpen}
              onClick={() => setFrameColorOpen((open) => !open)}
            >
              <span
                aria-hidden="true"
                className="block size-4 rounded-full ring-2 ring-foreground/20"
                style={{
                  backgroundColor: activeFrameFill === 'none' ? 'transparent' : activeFrameFill,
                  border: `2px solid ${activeFrameStroke}`,
                }}
              />
            </TipButton>
            <Divider />
          </>
        ) : null}
        {latexTarget ? (
          <>
            <TipButton
              label="Edit formula"
              tip={formulaEditorOpen ? 'Close formula editor' : 'Edit LaTeX formula'}
              active={formulaEditorOpen}
              pressed={formulaEditorOpen}
              onClick={toggleFormulaEditor}
            >
              <span className="font-serif text-[0.95rem] italic leading-none">fx</span>
            </TipButton>
            <Divider />
          </>
        ) : null}
        {hasSliders ? (
          <>
            <TipButton
              label="Graph sliders"
              tip={slidersOpen ? 'Hide graph sliders' : 'Show graph sliders'}
              active={slidersOpen}
              pressed={slidersOpen}
              onClick={toggleSliders}
            >
              <BoardToolIcon id="sliders" className="size-[1.125rem]" />
            </TipButton>
            <Divider />
          </>
        ) : null}

        <TipButton label="Duplicate" tip="Duplicate selection (⌘D)" onClick={duplicate}>
          <BoardToolIcon id="duplicate" className="size-[1.125rem]" />
        </TipButton>
        <TipButton label="Group" tip="Group selected items (⌘G)" disabled={!canGroup} onClick={group}>
          <BoardToolIcon id="group" className="size-[1.125rem]" />
        </TipButton>
        <TipButton label="Ungroup" tip="Ungroup selected group (⇧⌘G)" onClick={ungroup}>
          <BoardToolIcon id="ungroup" className="size-[1.125rem]" />
        </TipButton>
        <TipButton
          label={allLocked ? 'Unlock' : 'Lock'}
          tip={allLocked ? 'Unlock so you can move or edit' : 'Lock position on board'}
          active={allLocked}
          pressed={allLocked}
          onClick={toggleLock}
        >
          <BoardToolIcon id={allLocked ? 'unlock' : 'lock'} className="size-[1.125rem]" />
        </TipButton>

        <Divider />

        <TipButton label="Flip horizontal" tip="Mirror left to right" onClick={() => flip('x')}>
          <BoardToolIcon id="flipH" className="size-[1.125rem]" />
        </TipButton>
        <TipButton label="Flip vertical" tip="Mirror top to bottom" onClick={() => flip('y')}>
          <BoardToolIcon id="flipV" className="size-[1.125rem]" />
        </TipButton>
        <TipButton label="Bring to front" tip="Bring above other items (⌘])" onClick={() => order('front')}>
          <BoardToolIcon id="front" className="size-[1.125rem]" />
        </TipButton>
        <TipButton label="Send to back" tip="Send behind other items (⌘[)" onClick={() => order('back')}>
          <BoardToolIcon id="back" className="size-[1.125rem]" />
        </TipButton>

        <div className="group/tip relative">
          <ActionMenu
            label="Align & distribute"
            triggerClassName={selKey()}
            trigger={<BoardToolIcon id="align" className="size-[1.125rem]" />}
            items={[
              { section: 'Align', label: 'Align left', onSelect: () => { alignShapes(core, ids, 'left'); frame() } },
              { label: 'Align centre', onSelect: () => { alignShapes(core, ids, 'centerX'); frame() } },
              { label: 'Align right', onSelect: () => { alignShapes(core, ids, 'right'); frame() } },
              { label: 'Align top', onSelect: () => { alignShapes(core, ids, 'top'); frame() } },
              { label: 'Align middle', onSelect: () => { alignShapes(core, ids, 'middleY'); frame() } },
              { label: 'Align bottom', onSelect: () => { alignShapes(core, ids, 'bottom'); frame() } },
              { section: 'Distribute', label: 'Distribute horizontally', disabled: ids.length < 3, onSelect: () => { distributeShapes(core, ids, 'x'); frame() } },
              { label: 'Distribute vertically', disabled: ids.length < 3, onSelect: () => { distributeShapes(core, ids, 'y'); frame() } },
            ]}
          />
          <span
            role="tooltip"
            className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-default bg-raised px-2 py-1 text-[0.6875rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-100 group-hover/tip:opacity-100"
          >
            Align &amp; distribute
          </span>
        </div>

        <Divider />

        <TipButton label="Delete" tip="Delete selected items" danger onClick={remove}>
          <BoardToolIcon id="trash" className="size-[1.125rem]" />
        </TipButton>
        </div>
      </div>
    </>
  )
}
