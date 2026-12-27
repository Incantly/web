'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { WORKSPACE_THEME_EVENT } from '@/lib/workspaceTheme'
import { MascotHeadGlyph } from './workspace/AssistantMascotButton'
import { AppIcon } from './AppIcon'

type MermaidApi = (typeof import('mermaid'))['default']

let mermaidLoader: Promise<MermaidApi> | null = null
let configuredTheme: 'default' | 'dark' | null = null
let renderQueue: Promise<unknown> = Promise.resolve()
let renderCounter = 0

function detectTheme(): 'default' | 'dark' {
  if (typeof document === 'undefined') return 'default'
  if (document.documentElement.dataset.workspaceTheme === 'dark') return 'dark'
  if (document.documentElement.classList.contains('dark')) return 'dark'
  if (document.documentElement.dataset.theme === 'dark') return 'dark'
  return 'default'
}

async function getMermaid(): Promise<MermaidApi> {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then((mod) => mod.default)
  }
  const mermaid = await mermaidLoader
  const theme = detectTheme()
  if (configuredTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme,
      fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
      flowchart: { useMaxWidth: true, curve: 'basis' },
      sequence: { useMaxWidth: true },
    })
    configuredTheme = theme
  }
  return mermaid
}

/**
 * Repairs common single-character truncations at the end of a Mermaid diagram
 * (e.g. a stray Backspace deleting a trailing `]` or `"` like `C["Done"`).
 */
function repairTruncatedMermaid(source: string): string | null {
  const lines = source.split('\n')
  const lastIdx = lines.length - 1
  if (lastIdx < 0) return null
  const last = lines[lastIdx] ?? ''
  let fixed = last
  const quotes = (fixed.match(/"/g) ?? []).length
  if (quotes % 2 === 1) fixed += '"'
  const openBrackets = (fixed.match(/\[/g) ?? []).length - (fixed.match(/\]/g) ?? []).length
  if (openBrackets > 0) fixed += ']'.repeat(openBrackets)
  const openParens = (fixed.match(/\(/g) ?? []).length - (fixed.match(/\)/g) ?? []).length
  if (openParens > 0) fixed += ')'.repeat(openParens)
  const openBraces = (fixed.match(/\{/g) ?? []).length - (fixed.match(/\}/g) ?? []).length
  if (openBraces > 0) fixed += '}'.repeat(openBraces)
  if (fixed === last) return null
  lines[lastIdx] = fixed
  return lines.join('\n')
}

async function tryRenderOnce(mermaid: MermaidApi, source: string): Promise<string | null> {
  const id = `incantly-mmd-${++renderCounter}`
  try {
    const { svg } = await mermaid.render(id, source)
    return svg || null
  } catch {
    document.getElementById(`d${id}`)?.remove()
    document.getElementById(id)?.remove()
    return null
  }
}

/**
 * Renders Mermaid syntax to a sanitized SVG string via a serialized queue so
 * concurrent diagrams never race inside Mermaid's shared DOM scratchpad.
 * Retries once on transient cold-load failures and attempts a safe bracket
 * repair if the source was accidentally truncated.
 */
export function renderMermaidSvg(code: string): Promise<string | null> {
  const source = code.trim()
  if (!source || typeof window === 'undefined') return Promise.resolve(null)

  const run = async (): Promise<string | null> => {
    const mermaid = await getMermaid()
    const first = await tryRenderOnce(mermaid, source)
    if (first) return first

    // Retry once after a short tick for transient cold-load/font layout races
    await new Promise((resolve) => window.setTimeout(resolve, 150))
    const retry = await tryRenderOnce(mermaid, source)
    if (retry) return retry

    // Safe fallback if the last line is missing a closing quote/bracket
    const repaired = repairTruncatedMermaid(source)
    if (repaired) {
      return tryRenderOnce(mermaid, repaired)
    }
    return null
  }

  const next = renderQueue.then(run, run)
  renderQueue = next.catch(() => null)
  return next
}

const iconBtn =
  'grid size-7 place-items-center text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus'

export function MermaidDiagram({
  code,
  streaming = false,
  compact = false,
  className = '',
  defaultShowCode = false,
  editing,
  selected = false,
  onToggleEdit,
  onAddToChat,
}: {
  code: string
  /** True while the AI response is still streaming tokens into this fence. */
  streaming?: boolean
  /** Compact padding for narrow containers like the AI sidebar. */
  compact?: boolean
  className?: string
  defaultShowCode?: boolean
  /** When used inside Notes, toggles the inline ProseMirror source editor. */
  editing?: boolean
  /** True when the Mermaid block is selected in the note editor. */
  selected?: boolean
  onToggleEdit?: () => void
  /** Attaches this Mermaid diagram to the AI chat composer. */
  onAddToChat?: () => void
}) {
  const modalTitleId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [rendering, setRendering] = useState(true)
  const [showCode, setShowCode] = useState(defaultShowCode)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [themeVersion, setThemeVersion] = useState(0)
  const copyTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  useEffect(() => {
    const onTheme = () => setThemeVersion((v) => v + 1)
    window.addEventListener(WORKSPACE_THEME_EVENT, onTheme)
    return () => window.removeEventListener(WORKSPACE_THEME_EVENT, onTheme)
  }, [])

  useEffect(() => {
    const trimmed = code.trim()
    if (!trimmed) {
      setSvg(null)
      setFailed(false)
      setRendering(false)
      return
    }

    let cancelled = false
    setRendering(true)
    const delay = streaming ? 260 : 40
    const timer = window.setTimeout(() => {
      void renderMermaidSvg(trimmed).then((result) => {
        if (cancelled) return
        if (result) {
          setSvg(result)
          setFailed(false)
        } else if (!streaming) {
          setFailed(true)
        }
        setRendering(false)
      })
    }, delay)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [code, streaming, themeVersion])

  useEffect(() => {
    if (!actionsOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActionsOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [actionsOpen])

  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  async function handleCopy() {
    await navigator.clipboard?.writeText(code).catch(() => {})
    setCopied(true)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600)
  }

  const showRawFallback = showCode || (!streaming && failed && !svg)
  const toolbarVisible = actionsOpen || Boolean(editing)

  return (
    <>
      <div
        ref={rootRef}
        data-mermaid-diagram="true"
        data-selected={selected ? 'true' : undefined}
        onClick={() => setActionsOpen(true)}
        className={`relative cursor-pointer overflow-hidden rounded-none border bg-canvas transition-colors ${
          selected
            ? 'border-button ring-2 ring-button/30'
            : toolbarVisible
              ? 'border-foreground/30'
              : 'border-default'
        } ${className}`}
      >
        {toolbarVisible ? (
          <div
            data-mermaid-toolbar="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2 right-2 z-10 flex items-center border border-default bg-canvas/95 shadow-sm backdrop-blur-xs"
          >
            {onAddToChat ? (
              <button
                type="button"
                aria-label="Add diagram to chat"
                title="Add to chat"
                onClick={onAddToChat}
                className="inline-flex h-7 items-center gap-1 border-r border-default px-2 text-xs font-medium text-muted transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
              >
                <MascotHeadGlyph className="size-3.5" />
                <span>Add to chat</span>
              </button>
            ) : null}
            {onToggleEdit ? (
              <button
                type="button"
                aria-label={editing ? 'Hide code' : 'Edit code'}
                title={editing ? 'Hide code' : 'Edit code'}
                onClick={onToggleEdit}
                className={`${iconBtn} ${editing ? 'bg-surface text-foreground' : ''}`}
              >
                <AppIcon name="edit" className="size-3.5" />
              </button>
            ) : svg ? (
              <button
                type="button"
                aria-label={showCode ? 'Show diagram' : 'View code'}
                title={showCode ? 'Show diagram' : 'View code'}
                onClick={() => setShowCode((v) => !v)}
                className={`${iconBtn} ${showCode ? 'bg-surface text-foreground' : ''}`}
              >
                <AppIcon name="code" className="size-3.5" />
              </button>
            ) : null}

            <button
              type="button"
              aria-label={copied ? 'Copied' : 'Copy code'}
              title={copied ? 'Copied' : 'Copy code'}
              onClick={() => void handleCopy()}
              className={iconBtn}
            >
              <AppIcon name={copied ? 'check' : 'copy'} className="size-3.5" />
            </button>

            {svg && !showCode ? (
              <button
                type="button"
                aria-label="Expand diagram"
                title="Expand diagram"
                onClick={() => setExpanded(true)}
                className={iconBtn}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                </svg>
              </button>
            ) : null}
          </div>
        ) : null}

        {showRawFallback ? (
          <div className="bg-surface/40 p-3">
            {failed && !showCode ? (
              <p className="mb-2 text-xs text-muted">Could not render diagram — showing source.</p>
            ) : null}
            <pre className="overflow-x-auto text-[0.8125rem] leading-6 text-foreground">
              <code className="font-mono">{code}</code>
            </pre>
          </div>
        ) : svg ? (
          <div
            data-mermaid-svg="true"
            className={`overflow-x-auto ${compact ? 'p-3' : 'p-5'} [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full`}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <div className="flex items-center gap-2 px-4 py-6 text-xs text-muted">
            <span className="inline-block size-2 animate-pulse rounded-full bg-muted" />
            <span>{rendering || streaming ? 'Rendering diagram…' : 'Empty diagram'}</span>
          </div>
        )}
      </div>

      {expanded && svg ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={modalTitleId}
          onClick={() => setExpanded(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-none border border-default bg-canvas shadow-2xl"
          >
            <h3 id={modalTitleId} className="sr-only">Expanded diagram</h3>
            <div className="absolute top-3 right-3 z-10 flex items-center border border-default bg-canvas/95 shadow-sm">
              <button
                type="button"
                aria-label={copied ? 'Copied' : 'Copy code'}
                title={copied ? 'Copied' : 'Copy code'}
                onClick={() => void handleCopy()}
                className="grid size-8 place-items-center text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <AppIcon name={copied ? 'check' : 'copy'} className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Close diagram"
                title="Close diagram"
                onClick={() => setExpanded(false)}
                className="grid size-8 place-items-center text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <AppIcon name="close" className="size-4" />
              </button>
            </div>
            <div
              className="flex-1 overflow-auto p-8 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        </div>
      ) : null}
    </>
  )
}
