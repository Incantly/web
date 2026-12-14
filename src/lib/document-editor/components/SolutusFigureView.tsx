'use client'

import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createApp, type AppModeId, type MountedApp } from '@incantly/sdk'
import { DEFAULT_FIGURE_HEIGHT, useFigureHostOrLocal, type DocumentFigureRecord } from '../figureHost'

const MODE_OPTIONS: ReadonlyArray<{ id: AppModeId; label: string }> = [
  { id: 'figure', label: 'Figure' },
  { id: 'graphing', label: '2D Graph' },
  { id: 'graphing3d', label: '3D Space' },
]

const strAttr = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

function isSupportedMode(mode: string): mode is AppModeId {
  return MODE_OPTIONS.some((item) => item.id === mode)
}

type LoadState =
  | { status: 'loading'; figureId: string | null }
  | { status: 'ready'; figureId: string; record: DocumentFigureRecord }
  | { status: 'error'; figureId: string | null; message: string }

export function SolutusFigureView({ node, selected, editor }: ReactNodeViewProps) {
  const host = useFigureHostOrLocal()
  const figureId = strAttr(node.attrs.figureId)
  const title = strAttr(node.attrs.concept)
  const caption = strAttr(node.attrs.description)
  const editable = editor.isEditable

  const [loadState, setLoadState] = useState<LoadState>({ status: 'loading', figureId })
  const [mode, setMode] = useState<AppModeId>('figure')
  const [script, setScript] = useState('')
  const [draftScript, setDraftScript] = useState('')
  const [height, setHeight] = useState(DEFAULT_FIGURE_HEIGHT)
  const [showCode, setShowCode] = useState(false)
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
        const resolvedMode: AppModeId = isSupportedMode(record.mode) ? record.mode : 'figure'
        setMode(resolvedMode)
        setScript(record.script)
        setDraftScript(record.script)
        setHeight(record.height || DEFAULT_FIGURE_HEIGHT)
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
    void createApp({
      container,
      mode,
      script,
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
              {MODE_OPTIONS.map((option) => (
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
          {saving ? <span className="incantly-figure-view__status">Saving…</span> : null}
        </div>
      </div>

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
            placeholder="y = sin(x)"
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
