'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  AXIS_NUMBER_TYPE_OPTIONS,
  FIGURE_HEIGHT_PRESETS,
  parseSheetFromScript,
  sheetToCsv,
  type AxisNumberTypeId,
} from '@/components/product/workspace/figureModel'
import { useSolutusFigure } from '@/hooks/use-solutus-figure'
import { useAssistantOptional } from '@/hooks/use-assistant'
import { MascotHeadGlyph } from '@/components/product/workspace/AssistantMascotButton'
import { captureElementSnapshot, rememberBlockSnapshot } from '@/components/product/assistant/blockAttachmentPreview'
import { Select } from '@/components/product/workspace/Select'
import { Camera3DViewStrip } from '@/components/product/workspace/Camera3DViewStrip'
import { FigureGenerationOverlay } from './FigureGenerationOverlay'
import { FigureExpandModal } from './FigureExpandModal'

const strAttr = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

function formatSliderValue(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

function CornerIconButton({
  label,
  active,
  ariaExpanded,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  ariaExpanded?: boolean
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  children: React.ReactNode
}) {
  return (
    <div className="group/tip relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={ariaExpanded}
        data-active={active ? 'true' : undefined}
        onClick={onClick}
        className={`grid size-8 place-items-center rounded-lg transition-colors ${
          active
            ? 'bg-button/15 text-button'
            : 'text-foreground hover:bg-button/15 hover:text-button'
        }`}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-default bg-raised px-2 py-1 text-[0.6875rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-100 group-hover/tip:opacity-100"
      >
        {label}
      </span>
    </div>
  )
}

function IconTipButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <span className="incantly-figure-view__tip-wrap">
      <button
        type="button"
        className="incantly-figure-view__icon-btn"
        aria-label={label}
        data-active={active ? 'true' : undefined}
        onClick={onClick}
      >
        {children}
      </button>
      <span role="tooltip" className="incantly-figure-view__tip">
        {label}
      </span>
    </span>
  )
}

function FigurePresetIcon({ kind }: { kind: 'cartesian' | 'first_quadrant' | 'frameless' | 'sm' | 'md' | 'lg' | 'full' | 'half' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      {kind === 'cartesian' ? (
        <>
          <path d="M9 2.5v13M2.5 9h13" />
          <path d="M5 13c2-6 6-6 8-8" strokeOpacity={0.65} />
        </>
      ) : null}
      {kind === 'first_quadrant' ? (
        <>
          <path d="M3.5 2.5v12h12" />
          <path d="M5.5 12.5c2-5 5-7 8.5-7.5" strokeOpacity={0.7} />
        </>
      ) : null}
      {kind === 'frameless' ? (
        <>
          <rect x="3" y="3" width="12" height="12" rx="2.5" strokeDasharray="2.5 2.5" strokeOpacity={0.55} />
          <circle cx="9" cy="9" r="3" />
        </>
      ) : null}
      {kind === 'sm' ? (
        <rect x="3" y="6.5" width="12" height="5" rx="1.5" />
      ) : null}
      {kind === 'md' ? (
        <rect x="3" y="4.5" width="12" height="9" rx="1.5" />
      ) : null}
      {kind === 'lg' ? (
        <rect x="3" y="2.5" width="12" height="13" rx="1.5" />
      ) : null}
      {kind === 'full' ? (
        <>
          <rect x="2.5" y="4" width="13" height="10" rx="1.5" />
          <path d="M6.5 9h5M5.5 9l1.5-1.5M5.5 9l1.5 1.5M12.5 9L11 7.5M12.5 9L11 10.5" />
        </>
      ) : null}
      {kind === 'half' ? (
        <>
          <rect x="2.5" y="4" width="6" height="10" rx="1.5" fill="currentColor" fillOpacity={0.18} />
          <rect x="10.5" y="4" width="5" height="10" rx="1.5" strokeDasharray="2 2" strokeOpacity={0.55} />
        </>
      ) : null}
    </svg>
  )
}

/** Draw-only TipTap NodeView for `incantlyFigure`. All SDK & state logic lives in `useSolutusFigure`. */
export function SolutusFigureView({ node, selected, editor, getPos, deleteNode, updateAttributes }: ReactNodeViewProps) {
  const editable = editor.isEditable
  const figureId = strAttr(node.attrs.figureId)
  const nodeId = strAttr(node.attrs.id) ?? (figureId ? `figure:${figureId}` : undefined)
  const title = strAttr(node.attrs.concept)
  const caption = strAttr(node.attrs.description)
  const inlineSpec =
    node.attrs.spec && typeof node.attrs.spec === 'object'
      ? (node.attrs.spec as Record<string, unknown>)
      : null
  const legacyDisplayRev =
    node.attrs.display && typeof node.attrs.display === 'object' && typeof (node.attrs.display as { rev?: unknown }).rev === 'number'
      ? (node.attrs.display as { rev: number }).rev
      : undefined
  const displayRev =
    inlineSpec && typeof inlineSpec.rev === 'number'
      ? inlineSpec.rev
      : legacyDisplayRev
  const [editingOpen, setEditingOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [slidersStripMounted, setSlidersStripMounted] = useState(false)
  const [viewTab, setViewTab] = useState<'chart' | 'table'>('chart')
  const [tableSubView, setTableSubView] = useState<'grid' | 'csv'>('grid')
  const [copiedCsv, setCopiedCsv] = useState(false)
  const [editingCells, setEditingCells] = useState<Record<string, string>>({})
  const [expandOpen, setExpandOpen] = useState(false)
  const wrapperRef = useRef<HTMLElement | null>(null)
  const assistant = useAssistantOptional()
  const activeNoteId = assistant?.context.note?.id ?? null

  const fig = useSolutusFigure({
    figureId,
    title,
    caption,
    displayRev,
    inlineDisplay: inlineSpec,
    editable,
    deleteNode,
    updateAttributes,
  })

  const sheetData = useMemo(
    () => (!fig.isControlsOnly ? parseSheetFromScript(fig.draftScript || fig.script) : null),
    [fig.isControlsOnly, fig.draftScript, fig.script],
  )
  const csvText = useMemo(() => (sheetData ? sheetToCsv(sheetData) : ''), [sheetData])
  const effectiveViewTab = sheetData ? viewTab : 'chart'

  const commitInlineCell = (ref: string, rawFallback: string) => {
    const draft = editingCells[ref]
    if (draft === undefined) return
    setEditingCells((prev) => {
      const next = { ...prev }
      delete next[ref]
      return next
    })
    if (draft.trim() !== rawFallback.trim()) {
      fig.applySheetCell(ref, draft)
    }
  }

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

  const slidersStripVisible = !fig.isControlsOnly && (fig.aiBusyMode === 'sliders' || fig.aiBusyMode === 'both')

  // Sync O(1) `data-half-pair` attribute on the TipTap `.react-renderer.node-incantlyFigure`
  // host so adjacent `layout="half"` figures sit side-by-side while lone `half` figures stay full-width.
  useEffect(() => {
    const host = wrapperRef.current?.closest('.react-renderer.node-incantlyFigure') as HTMLElement | null
    if (!host) return
    const syncPairState = (el: HTMLElement | null) => {
      if (!el || !el.classList.contains('node-incantlyFigure')) return
      const isHalf = el.dataset.figureLayout === 'half'
      const prev = el.previousElementSibling as HTMLElement | null
      const next = el.nextElementSibling as HTMLElement | null
      const paired =
        isHalf &&
        ((prev?.classList.contains('node-incantlyFigure') && prev.dataset.figureLayout === 'half') ||
          (next?.classList.contains('node-incantlyFigure') && next.dataset.figureLayout === 'half'))
      if (paired) el.dataset.halfPair = 'true'
      else delete el.dataset.halfPair
    }
    host.dataset.figureLayout = fig.layout
    const prev = host.previousElementSibling as HTMLElement | null
    const next = host.nextElementSibling as HTMLElement | null
    syncPairState(host)
    syncPairState(prev)
    syncPairState(next)
    return () => {
      delete host.dataset.figureLayout
      delete host.dataset.halfPair
      syncPairState(prev)
      syncPairState(next)
    }
  }, [fig.layout])

  useEffect(() => {
    if (slidersStripVisible) {
      setSlidersStripMounted(true)
      return
    }
    if (!slidersStripMounted) return
    const timer = window.setTimeout(() => {
      setSlidersStripMounted(false)
    }, 1800)
    return () => window.clearTimeout(timer)
  }, [slidersStripVisible, slidersStripMounted])

  const showCornerActions = !fig.isControlsOnly || editable || fig.hasClockAnimation || Boolean(sheetData)
  const cornerActions = showCornerActions ? (
    <div
      role="toolbar"
      aria-label="Figure actions"
      aria-orientation="vertical"
      className="incantly-figure-view__corner-actions gloss-panel flex flex-col items-center gap-0.5 rounded-2xl p-1"
      onMouseDown={(event) => event.stopPropagation()}
    >
      {sheetData && fig.loadState.status === 'ready' ? (
        <CornerIconButton
          label={effectiveViewTab === 'table' ? 'Show chart' : 'View table & CSV'}
          active={effectiveViewTab === 'table'}
          onClick={() => setViewTab((v) => (v === 'table' ? 'chart' : 'table'))}
        >
          {effectiveViewTab === 'table' ? (
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="M2.5 14.5h13M5 14.5V9.5M9 14.5V4.5M13 14.5V7" />
            </svg>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <rect x="2.5" y="3" width="13" height="12" rx="1.5" />
              <path d="M2.5 7h13M7 7v8" />
            </svg>
          )}
        </CornerIconButton>
      ) : null}
      {!fig.isControlsOnly && fig.loadState.status === 'ready' && effectiveViewTab === 'chart' ? (
        <CornerIconButton
          label={fig.transparentBg ? 'Restore background' : 'Remove background'}
          active={fig.transparentBg}
          onClick={fig.toggleTransparentBg}
        >
          <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className="size-4">
            <rect x="2.5" y="2.5" width="13" height="13" rx="2" strokeDasharray={fig.transparentBg ? '2.5 2' : undefined} />
            <rect x="4.5" y="4.5" width="3" height="3" fill="currentColor" fillOpacity={0.35} stroke="none" />
            <rect x="10.5" y="4.5" width="3" height="3" fill="currentColor" fillOpacity={0.35} stroke="none" />
            <rect x="7.5" y="7.5" width="3" height="3" fill="currentColor" fillOpacity={0.35} stroke="none" />
            <rect x="4.5" y="10.5" width="3" height="3" fill="currentColor" fillOpacity={0.35} stroke="none" />
            <rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" fillOpacity={0.35} stroke="none" />
          </svg>
        </CornerIconButton>
      ) : null}
      {!fig.isControlsOnly && !fig.is3D && fig.loadState.status === 'ready' && effectiveViewTab === 'chart' ? (
        <CornerIconButton
          label={fig.grid ? 'Hide grid lines' : 'Show grid lines'}
          active={!fig.grid}
          onClick={fig.toggleGrid}
        >
          <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" className="size-4">
            <path d="M3 14.5h12M3 3.5v11" />
            <path d="M7 4v10M11 4v10M3.5 7h11M3.5 11h11" strokeOpacity={fig.grid ? 0.85 : 0.25} strokeDasharray={fig.grid ? undefined : '2 2'} />
            {!fig.grid ? <path d="M3.5 3.5l11 11" strokeWidth={1.6} /> : null}
          </svg>
        </CornerIconButton>
      ) : null}
      {fig.hasClockAnimation && fig.loadState.status === 'ready' && effectiveViewTab === 'chart' ? (
        <div className="group/tip relative">
          <button
            type="button"
            className="grid h-8 min-w-8 place-items-center rounded-lg px-1.5 text-[11px] font-semibold tabular-nums text-foreground transition-colors hover:bg-button/15 hover:text-button"
            aria-label={`Animation speed ${fig.playbackSpeed}x`}
            onClick={fig.cyclePlaybackSpeed}
          >
            {fig.playbackSpeed}×
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 whitespace-nowrap rounded-lg border border-default bg-raised px-2 py-1 text-[0.6875rem] font-medium text-foreground opacity-0 shadow-md transition-opacity duration-100 group-hover/tip:opacity-100"
          >
            Animation speed
          </span>
        </div>
      ) : null}
      {editable && activeNoteId ? (
        <CornerIconButton
          label="Add to chat"
          onClick={(event) => {
            const targetId = figureId ?? nodeId ?? 'figure'
            const thumbnailDataUrl = captureElementSnapshot(
              event.currentTarget.closest('.incantly-figure-view'),
            )
            rememberBlockSnapshot(targetId, thumbnailDataUrl)
            assistant?.attachBlock({
              noteId: activeNoteId,
              kind: 'figure',
              targetId,
              title: title || (fig.is3D ? '3D Figure' : 'Figure'),
              is3D: fig.is3D,
              source: fig.draftScript.trim() || undefined,
              thumbnailDataUrl,
            })
          }}
        >
          <MascotHeadGlyph className="size-4" />
        </CornerIconButton>
      ) : null}
      {editable ? (
        <CornerIconButton
          label={editingOpen ? 'Done editing' : 'Edit figure'}
          active={editingOpen}
          ariaExpanded={editingOpen}
          onClick={() => {
            setEditingOpen((open) => !open)
            setConfirmDelete(false)
          }}
        >
          {editingOpen ? (
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="M3.5 9.5 7 13l7.5-8" />
            </svg>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="size-4">
              <path d="M12.5 3.25a1.77 1.77 0 0 1 2.5 2.5L6.5 14.25l-3.5 1 1-3.5 8.5-8.5Z" />
            </svg>
          )}
        </CornerIconButton>
      ) : null}
    </div>
  ) : null

  const selectFigure = (event: React.PointerEvent) => {
    if (!editable) return
    const target = event.target as HTMLElement | null
    if (
      target?.closest(
        'input, textarea, select, button, a, .incantly-figure-view__drawer, .incantly-figure-view__corner-actions',
      )
    ) {
      return
    }
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos === 'number') {
      editor.chain().setNodeSelection(pos).focus().run()
    }
  }

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      as="figure"
      data-node-id={nodeId}
      data-incantly-figure=""
      data-figure-id={figureId ?? undefined}
      data-incantly-node="figure"
      data-layout={fig.layout}
      data-mode={fig.rawMode}
      data-editing={editingOpen ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      contentEditable={false}
      onPointerDownCapture={selectFigure}
      className="incantly-figure-view"
    >
      {!fig.isControlsOnly ? (
        <div
          className="incantly-figure-view__frame"
          data-transparent-bg={fig.transparentBg && effectiveViewTab === 'chart' ? 'true' : undefined}
        >
          {cornerActions}
          {fig.is3D && fig.loadState.status === 'ready' ? (
            <Camera3DViewStrip
              onSelect={fig.set3DCameraView}
              className="absolute left-2 top-2 z-20"
            />
          ) : null}
          {fig.loadState.status === 'loading' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: fig.height }}>
              Loading figure…
            </div>
          ) : fig.loadState.status === 'error' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: 120 }}>
              <span>{fig.loadState.message}</span>
              {figureId ? (
                <button type="button" className="incantly-figure-view__btn" onClick={fig.retryLoad}>
                  Retry
                </button>
              ) : null}
            </div>
          ) : (
            <div className="relative" style={{ minHeight: fig.height }}>
              <div
                ref={fig.mountRef}
                className={`incantly-figure-view__stage${effectiveViewTab === 'table' ? ' hidden' : ''}`}
                style={{ minHeight: fig.height }}
                onMouseDown={(event) => event.stopPropagation()}
              />
              {!fig.schedulerMounted && fig.frozenSnapshot && effectiveViewTab === 'chart' ? (
                <img
                  src={fig.frozenSnapshot}
                  alt={title ?? 'Figure preview'}
                  className="pointer-events-none absolute inset-0 size-full object-contain"
                />
              ) : null}
              {effectiveViewTab === 'table' && sheetData ? (
                <div
                  className="incantly-figure-view__sheet"
                  style={{ minHeight: fig.height }}
                  onMouseDown={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  <div className="incantly-figure-view__sheet-header">
                    <div className="incantly-figure-view__segmented" role="tablist" aria-label="Inline data view">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tableSubView === 'grid'}
                        data-active={tableSubView === 'grid' ? 'true' : undefined}
                        className="incantly-figure-view__seg-btn"
                        onClick={() => setTableSubView('grid')}
                      >
                        Table
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tableSubView === 'csv'}
                        data-active={tableSubView === 'csv' ? 'true' : undefined}
                        className="incantly-figure-view__seg-btn"
                        onClick={() => setTableSubView('csv')}
                      >
                        CSV
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {sheetData.isSheetNative ? (
                        <span className="incantly-figure-view__sheet-hint">Edit cells to update chart</span>
                      ) : null}
                      <button
                        type="button"
                        className="incantly-figure-view__sheet-action"
                        onClick={handleCopyCsv}
                      >
                        {copiedCsv ? 'Copied' : 'Copy CSV'}
                      </button>
                    </div>
                  </div>
                  {tableSubView === 'grid' ? (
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
                                        onBlur={() => commitInlineCell(key, raw)}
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
              <button
                type="button"
                className="incantly-figure-view__expand-btn"
                data-clock-offset={fig.hasClockAnimation && effectiveViewTab === 'chart' ? 'true' : undefined}
                aria-label="Expand figure"
                title="Expand interactive view"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={() => setExpandOpen(true)}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-3.5"
                >
                  <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
                </svg>
              </button>
            </div>
          )}
          <FigureGenerationOverlay
            visible={fig.aiBusyMode === 'edit' || fig.aiBusyMode === 'both'}
            label={fig.rawMode === 'simulation' ? 'Rendering simulation…' : 'Updating figure…'}
          />
        </div>
      ) : (
        <>
          {cornerActions}
          {fig.is3D && fig.loadState.status === 'ready' ? (
            <Camera3DViewStrip
              onSelect={fig.set3DCameraView}
              className="absolute left-2 top-2 z-20"
            />
          ) : null}
          {fig.loadState.status === 'loading' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: 64 }}>Loading controls…</div>
          ) : fig.loadState.status === 'error' ? (
            <div className="incantly-figure-view__state" style={{ minHeight: 64 }}>
              <span>{fig.loadState.message}</span>
              {figureId ? (
                <button type="button" className="incantly-figure-view__btn" onClick={fig.retryLoad}>
                  Retry
                </button>
              ) : null}
            </div>
          ) : (
            <div className="incantly-figure-view__sliders relative" onMouseDown={(event) => event.stopPropagation()}>
              {fig.sliders.map((slider) => {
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
                      onChange={(event) => fig.updateSlider(slider, Number(event.target.value))}
                      className="incantly-figure-view__range"
                    />
                  </label>
                )
              })}
              <FigureGenerationOverlay
                visible={fig.aiBusyMode !== 'none'}
                label="Updating sliders…"
              />
            </div>
          )}
        </>
      )}

      {slidersStripMounted ? (
        <div
          data-sliders-gen-strip="true"
          className="relative mt-2 h-16 overflow-hidden rounded-xl"
        >
          <FigureGenerationOverlay visible={slidersStripVisible} label="Updating sliders…" />
        </div>
      ) : null}

      {editingOpen && editable && fig.loadState.status === 'ready' ? (
        <div
          className="incantly-figure-view__drawer"
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {!fig.isControlsOnly && fig.rawMode !== 'graphing3d' ? (
            <div className="incantly-figure-view__axes-row" role="group" aria-label="Axis number types and labels">
              {([
                ['xaxis', 'X axis', fig.xAxisDraft],
                ['yaxis', 'Y axis', fig.yAxisDraft],
              ] as const).map(([axis, heading, draft]) => (
                <div key={axis} className="incantly-figure-view__axis-control">
                  <span className="incantly-figure-view__axis-heading">{heading}</span>
                  <Select
                    aria-label={`${heading} number type`}
                    className="incantly-figure-view__select"
                    value={draft.type}
                    onChange={(event) =>
                      fig.setAxisFormat(axis, {
                        ...draft,
                        type: event.target.value as AxisNumberTypeId,
                      })
                    }
                  >
                    {AXIS_NUMBER_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                  {draft.type === 'unit' ? (
                    <input
                      type="text"
                      aria-label={`${heading} unit suffix`}
                      className="incantly-figure-view__axis-input incantly-figure-view__axis-input--unit"
                      placeholder="yr, m/s…"
                      value={draft.unit}
                      onChange={(event) =>
                        fig.setAxisFormat(axis, { ...draft, unit: event.target.value })
                      }
                    />
                  ) : null}
                  <input
                    type="text"
                    aria-label={`${heading} title`}
                    className="incantly-figure-view__axis-input"
                    placeholder="Label"
                    value={draft.label}
                    onChange={(event) =>
                      fig.setAxisFormat(axis, { ...draft, label: event.target.value })
                    }
                  />
                </div>
              ))}
            </div>
          ) : null}

          <div className="incantly-figure-view__code">
            <div className="incantly-figure-view__code-actions">
              <div className="incantly-figure-view__sizes" role="group" aria-label="Figure size, graph type, and width">
                {!fig.isControlsOnly ? (
                  <>
                    <IconTipButton
                      label="Cartesian axes"
                      active={fig.graphStyle === 'cartesian'}
                      onClick={() => fig.setGraphStyle('cartesian')}
                    >
                      <FigurePresetIcon kind="cartesian" />
                    </IconTipButton>
                    <IconTipButton
                      label="First quadrant"
                      active={fig.graphStyle === 'first_quadrant'}
                      onClick={() => fig.setGraphStyle('first_quadrant')}
                    >
                      <FigurePresetIcon kind="first_quadrant" />
                    </IconTipButton>
                    <IconTipButton
                      label="Frameless"
                      active={fig.graphStyle === 'frameless'}
                      onClick={() => fig.setGraphStyle('frameless')}
                    >
                      <FigurePresetIcon kind="frameless" />
                    </IconTipButton>
                    <span className="incantly-figure-view__sep" aria-hidden="true" />
                  </>
                ) : null}
                {!fig.isControlsOnly ? FIGURE_HEIGHT_PRESETS.map((preset) => {
                  const iconKind = preset.id === 'compact' ? 'sm' : preset.id === 'tall' ? 'lg' : 'md'
                  return (
                    <IconTipButton
                      key={preset.id}
                      label={`Height: ${preset.label}`}
                      active={fig.height === preset.height}
                      onClick={() => fig.setHeight(preset.height)}
                    >
                      <FigurePresetIcon kind={iconKind} />
                    </IconTipButton>
                  )
                }) : null}
                {!fig.isControlsOnly ? <span className="incantly-figure-view__sep" aria-hidden="true" /> : null}
                <IconTipButton
                  label={fig.layout === 'half' ? 'Half width (switch to full)' : 'Full width (switch to half)'}
                  active={fig.layout === 'half'}
                  onClick={fig.toggleLayout}
                >
                  <FigurePresetIcon kind={fig.layout === 'half' ? 'half' : 'full'} />
                </IconTipButton>
              </div>
              <div className="flex items-center gap-2">
                {confirmDelete ? (
                  <>
                    <button
                      type="button"
                      className="incantly-figure-view__cancel-link"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="incantly-figure-view__delete-link incantly-figure-view__delete-link--confirm"
                      onClick={fig.removeFigure}
                    >
                      Confirm delete
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="incantly-figure-view__delete-link"
                    aria-label="Delete figure"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  disabled={fig.saving}
                  className="gloss-btn gloss-btn--light incantly-figure-view__btn incantly-figure-view__btn--action"
                  onClick={fig.runScript}
                >
                  Run
                </button>
                <button
                  type="button"
                  disabled={fig.saving}
                  className="gloss-btn gloss-btn--fill incantly-figure-view__btn incantly-figure-view__btn--action incantly-figure-view__btn--primary"
                  onClick={fig.saveScript}
                >
                  {fig.saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {!fig.isControlsOnly && fig.loadState.status === 'ready' ? (
        <FigureExpandModal
          open={expandOpen}
          onClose={() => setExpandOpen(false)}
          title={title}
          mode={fig.mode}
          rawMode={fig.rawMode}
          script={fig.script}
          axes={fig.axes}
          grid={fig.grid}
          playbackSpeed={fig.playbackSpeed}
          transparentBg={fig.transparentBg}
          sheetData={sheetData}
          onEditCell={fig.applySheetCell}
        />
      ) : null}
    </NodeViewWrapper>
  )
}
