'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useState, type CSSProperties } from 'react'
import {
  AXIS_NUMBER_TYPE_OPTIONS,
  FIGURE_HEIGHT_PRESETS,
  type AxisNumberTypeId,
} from '@/components/product/workspace/figureModel'
import { useSolutusFigure } from '@/hooks/use-solutus-figure'
import { Select } from '@/components/product/workspace/Select'

const strAttr = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

function formatSliderValue(value: number): string {
  if (Math.abs(value) >= 100) return String(Math.round(value))
  return Number(value.toFixed(2)).toString()
}

/** Draw-only TipTap NodeView for `incantlyFigure`. All SDK & state logic lives in `useSolutusFigure`. */
export function SolutusFigureView({ node, selected, editor, deleteNode, updateAttributes }: ReactNodeViewProps) {
  const editable = editor.isEditable
  const figureId = strAttr(node.attrs.figureId)
  const title = strAttr(node.attrs.concept)
  const caption = strAttr(node.attrs.description)
  const [editingOpen, setEditingOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const fig = useSolutusFigure({
    figureId,
    title,
    caption,
    editable,
    deleteNode,
    updateAttributes,
  })

  const cornerActions = editable ? (
    <div
      className="incantly-figure-view__corner-actions"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="incantly-figure-view__corner-btn"
        aria-expanded={editingOpen}
        aria-label={editingOpen ? 'Close figure editor' : 'Edit figure'}
        onClick={() => {
          setEditingOpen((open) => !open)
          setConfirmDelete(false)
        }}
      >
        {editingOpen ? 'Done' : 'Edit'}
      </button>
    </div>
  ) : null

  return (
    <NodeViewWrapper
      as="figure"
      data-incantly-figure=""
      data-figure-id={figureId ?? undefined}
      data-incantly-node="figure"
      data-layout={fig.layout}
      data-mode={fig.rawMode}
      data-editing={editingOpen ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      contentEditable={false}
      className="incantly-figure-view"
    >
      {!fig.isControlsOnly ? (
        <div className="incantly-figure-view__frame">
          {cornerActions}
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
            <div
              ref={fig.mountRef}
              className="incantly-figure-view__stage"
              style={{ minHeight: fig.height }}
              onMouseDown={(event) => event.stopPropagation()}
            />
          )}
          {fig.renderError ? <div className="incantly-figure-view__error-bar">{fig.renderError}</div> : null}
        </div>
      ) : (
        <>
          {cornerActions}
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
            <div className="incantly-figure-view__sliders" onMouseDown={(event) => event.stopPropagation()}>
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
                            <span className="incantly-figure-view__slider-name">({slider.name})</span>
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
            </div>
          )}
          {fig.renderError ? <div className="incantly-figure-view__error-bar">{fig.renderError}</div> : null}
        </>
      )}

      {editingOpen && editable && fig.loadState.status === 'ready' ? (
        <div
          className="incantly-figure-view__drawer"
          onMouseDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {fig.canAskAi && !fig.isControlsOnly ? (
            <form className="incantly-figure-view__ai" onSubmit={fig.submitAskAi}>
              <input
                type="text"
                value={fig.aiPrompt}
                onChange={(event) => fig.setAiPrompt(event.target.value)}
                disabled={fig.drawing}
                aria-label="Ask AI to edit this figure"
                placeholder="Ask AI to change this figure…"
                className="incantly-figure-view__ai-input"
              />
              <button
                type="submit"
                disabled={fig.drawing || !fig.aiPrompt.trim()}
                className="gloss-btn gloss-btn--fill incantly-figure-view__btn incantly-figure-view__btn--primary"
              >
                {fig.drawing ? 'Drawing…' : 'Apply AI'}
              </button>
            </form>
          ) : null}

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
            <textarea
              value={fig.draftScript}
              onChange={(event) => fig.setDraftScript(event.target.value)}
              onKeyDown={fig.handleScriptKeyDown}
              rows={4}
              spellCheck={false}
              aria-label="Solutus figure script"
              className="incantly-figure-view__textarea"
            />
            <div className="incantly-figure-view__code-actions">
              <div className="incantly-figure-view__sizes" role="group" aria-label="Figure size, graph type, and width">
                {!fig.isControlsOnly ? (
                  <>
                    <button
                      type="button"
                      className="incantly-figure-view__btn"
                      data-active={fig.graphStyle === 'cartesian' ? 'true' : undefined}
                      onClick={() => fig.setGraphStyle('cartesian')}
                    >
                      Cartesian
                    </button>
                    <button
                      type="button"
                      className="incantly-figure-view__btn"
                      data-active={fig.graphStyle === 'first_quadrant' ? 'true' : undefined}
                      onClick={() => fig.setGraphStyle('first_quadrant')}
                    >
                      First quadrant
                    </button>
                    <button
                      type="button"
                      className="incantly-figure-view__btn"
                      data-active={fig.graphStyle === 'frameless' ? 'true' : undefined}
                      onClick={() => fig.setGraphStyle('frameless')}
                    >
                      Frameless
                    </button>
                  </>
                ) : null}
                {!fig.isControlsOnly ? FIGURE_HEIGHT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="incantly-figure-view__btn"
                    data-active={fig.height === preset.height ? 'true' : undefined}
                    onClick={() => fig.setHeight(preset.height)}
                  >
                    {preset.label}
                  </button>
                )) : null}
                <button
                  type="button"
                  className="incantly-figure-view__btn"
                  data-active={fig.layout === 'half' ? 'true' : undefined}
                  onClick={fig.toggleLayout}
                >
                  {fig.layout === 'half' ? 'Half width' : 'Full width'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                {confirmDelete ? (
                  <>
                    <button
                      type="button"
                      className="incantly-figure-view__btn"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="incantly-figure-view__btn incantly-figure-view__corner-btn--danger"
                      onClick={fig.removeFigure}
                    >
                      Confirm delete
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="incantly-figure-view__btn incantly-figure-view__corner-btn--danger"
                    aria-label="Delete figure"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  disabled={fig.saving}
                  className="gloss-btn gloss-btn--fill incantly-figure-view__btn incantly-figure-view__btn--primary"
                  onClick={fig.applyScript}
                >
                  {fig.saving ? 'Saving…' : 'Run & Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {caption ? <figcaption className="incantly-figure-view__caption">{caption}</figcaption> : null}
    </NodeViewWrapper>
  )
}
