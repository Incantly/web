'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { createApp, type AppModeId, type MountedApp } from '@incantly/sdk'
import {
  clampFigureHeight,
  FIGURE_HEIGHT_DEFAULT,
  FIGURE_HEIGHT_PRESETS,
  FIGURE_MODES,
  normalizeFigurePrompt,
  resolveFigureMode,
} from '@/components/product/workspace/figureModel'
import { useFigureHostOrLocal, type DocumentFigureRecord } from '../figureHost'

const strAttr = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

type LoadState =
  | { status: 'loading'; figureId: string | null }
  | { status: 'ready'; figureId: string; record: DocumentFigureRecord }
  | { status: 'error'; figureId: string | null; message: string }

export function SolutusFigureView({ node, selected, editor, updateAttributes }: ReactNodeViewProps) {
  const host = useFigureHostOrLocal()
  const figureId = strAttr(node.attrs.figureId)
  const title = strAttr(node.attrs.concept)
  const caption = strAttr(node.attrs.description)
  const editable = editor.isEditable
  const canAskAi = editable && typeof host.draw === 'function'

  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading', figureId })
  const [mode, setMode] = useState<AppModeId>('figure')
  const [script, setScript] = useState('')
  const [draftScript, setDraftScript] = useState('')
  const [height, setHeight] = useState(FIGURE_HEIGHT_DEFAULT)
  const [showCode, setShowCode] = useState(false)
  const [showAi, setShowAi] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [drawing, setDrawing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [runVersion, setRunVersion] = useState(0)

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
        setDraftScript(record.script)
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
    setSaveError(null)
    void createApp({
      container,
      mode,
      size: { width: 'fill', height },
      ui: {
        fileFeatures: false,
        menu: true,
        undoRedo: editable,
        clockBar: true,
        zoomButtons: true,
        resetButton: true,
        dragPoints: editable,
        panAndZoom: true,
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
            setSaveError(firstError.message)
          }
        }
        app.screen.paint()
      },
      () => {
        if (!cancelled) setSaveError('Could not render this figure script.')
      },
    )

    return () => {
      cancelled = true
      mounted?.destroy()
      if (mounted && appRef.current === mounted) appRef.current = null
    }
  }, [loadState.status, mode, script, height, editable, runVersion])

  const persistUpdate = useCallback(async (patch: { mode?: AppModeId; script?: string; height?: number }) => {
    if (!figureId || !editable) return
    setSaving(true)
    setSaveError(null)
    try {
      await host.update(figureId, patch)
    } catch (error: unknown) {
      setSaveError(host.describeError?.(error) ?? 'Could not save figure changes.')
    } finally {
      setSaving(false)
    }
  }, [figureId, editable, host])

  const handleModeChange = (nextMode: AppModeId) => {
    if (!editable || nextMode === mode) return
    setMode(nextMode)
    void persistUpdate({ mode: nextMode })
  }

  const handleHeightChange = (nextHeight: number) => {
    if (!editable || nextHeight === height) return
    const clamped = clampFigureHeight(nextHeight)
    setHeight(clamped)
    void persistUpdate({ height: clamped })
  }

  const handleApplyScript = () => {
    if (!editable) return
    setScript(draftScript)
    setRunVersion((v) => v + 1)
    void persistUpdate({ script: draftScript })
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
    setSaveError(null)
    try {
      const updated = await host.draw(figureId, { prompt, mode })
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
      setSaveError(host.describeError?.(error) ?? 'Could not draw this figure with AI.')
    } finally {
      setDrawing(false)
    }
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
      <div className="incantly-figure-view__bar">
        <span className="incantly-figure-view__title">{title ?? 'Interactive Figure'}</span>
        <div className="incantly-figure-view__controls">
          {editable ? (
            <div className="incantly-figure-view__modes" role="group" aria-label="Figure mode">
              {FIGURE_MODES.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="incantly-figure-view__btn"
                  data-active={mode === option.id ? 'true' : undefined}
                  onClick={() => handleModeChange(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}
          {editable ? (
            <div className="incantly-figure-view__sizes" role="group" aria-label="Figure height">
              {FIGURE_HEIGHT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="incantly-figure-view__btn"
                  data-active={height === preset.height ? 'true' : undefined}
                  aria-label={`Set figure height to ${preset.id}`}
                  onClick={() => handleHeightChange(preset.height)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          ) : null}
          {canAskAi ? (
            <button
              type="button"
              className="incantly-figure-view__btn"
              aria-expanded={showAi}
              data-active={showAi ? 'true' : undefined}
              onClick={() => setShowAi((open) => !open)}
            >
              Ask AI
            </button>
          ) : null}
          {editable ? (
            <button
              type="button"
              className="incantly-figure-view__btn"
              aria-expanded={showCode}
              data-active={showCode ? 'true' : undefined}
              onClick={() => setShowCode((open) => !open)}
            >
              {showCode ? 'Hide script' : 'Script'}
            </button>
          ) : null}
          {saving || drawing ? (
            <span className="incantly-figure-view__status">{drawing ? 'Drawing…' : 'Saving…'}</span>
          ) : null}
        </div>
      </div>

      {showAi && canAskAi && loadState.status === 'ready' ? (
        <form className="incantly-figure-view__ai" onSubmit={handleAskAiSubmit}>
          <input
            type="text"
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.target.value)}
            disabled={drawing}
            aria-label="Ask AI to draw or edit this figure"
            placeholder="Describe what to plot or change (e.g. damped sine wave with slider)…"
            className="incantly-figure-view__ai-input"
          />
          <button
            type="submit"
            disabled={drawing || !aiPrompt.trim()}
            className="incantly-figure-view__btn incantly-figure-view__btn--primary"
          >
            {drawing ? 'Drawing…' : 'Draw'}
          </button>
        </form>
      ) : null}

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

      {showCode && editable && loadState.status === 'ready' ? (
        <div className="incantly-figure-view__code">
          <textarea
            value={draftScript}
            onChange={(event) => setDraftScript(event.target.value)}
            onKeyDown={handleScriptKeyDown}
            rows={5}
            spellCheck={false}
            aria-label="Solutus figure script"
            placeholder="f(x) = sin(x)"
            className="incantly-figure-view__textarea"
          />
          <div className="incantly-figure-view__code-actions">
            {saveError ? <span className="incantly-figure-view__error">{saveError}</span> : <span className="incantly-figure-view__hint">⌘/Ctrl + Enter to run</span>}
            <button
              type="button"
              className="incantly-figure-view__btn incantly-figure-view__btn--primary"
              onClick={handleApplyScript}
            >
              Run &amp; Save
            </button>
          </div>
        </div>
      ) : saveError ? (
        <div className="incantly-figure-view__error-bar">{saveError}</div>
      ) : null}

      {caption ? <figcaption className="incantly-figure-view__caption">{caption}</figcaption> : null}
    </NodeViewWrapper>
  )
}
