'use client'

const STORAGE_PREFIX = 'incantly:block-snap:'
const memorySnapshots = new Map<string, string>()

/** Stores a figure or Mermaid diagram snapshot thumbnail in memory + sessionStorage by targetId. */
export function rememberBlockSnapshot(targetId: string, dataUrl: string | undefined): void {
  if (!targetId || !dataUrl) return
  memorySnapshots.set(targetId, dataUrl)
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${targetId}`, dataUrl)
  } catch {
    // Ignore storage quota errors; in-memory cache still works for the session.
  }
}

/** Retrieves a cached snapshot thumbnail for a figure or Mermaid diagram. */
export function getBlockSnapshot(targetId: string): string | undefined {
  const mem = memorySnapshots.get(targetId)
  if (mem) return mem
  try {
    const stored = sessionStorage.getItem(`${STORAGE_PREFIX}${targetId}`)
    if (stored) {
      memorySnapshots.set(targetId, stored)
      return stored
    }
  } catch {
    // Ignore storage read errors.
  }
  return undefined
}

/**
 * Captures a lightweight visual snapshot (PNG or SVG data URL) from a rendered Figure
 * or Mermaid diagram DOM container so chat bubbles show the visual instead of raw IDs/code.
 */
export function captureElementSnapshot(container: Element | null): string | undefined {
  if (!container || typeof document === 'undefined') return undefined

  // 1. Prefer rendered <canvas> (2D/3D Solutus figures)
  const canvas = container.querySelector('canvas')
  if (canvas && canvas.width > 0 && canvas.height > 0) {
    try {
      const maxWidth = 360
      const scale = canvas.width > maxWidth ? maxWidth / canvas.width : 1
      const w = Math.max(1, Math.round(canvas.width * scale))
      const h = Math.max(1, Math.round(canvas.height * scale))
      const out = document.createElement('canvas')
      out.width = w
      out.height = h
      const ctx = out.getContext('2d')
      if (ctx) {
        ctx.drawImage(canvas, 0, 0, w, h)
        const url = out.toDataURL('image/png')
        if (url && url.length > 64) return url
      }
    } catch {
      // Fall through to SVG capture if canvas is tainted.
    }
  }

  // 2. Fallback to rendered <svg> (Mermaid diagrams or SVG figures)
  const svgs = Array.from(container.querySelectorAll('svg')).filter((svg) => {
    const rect = svg.getBoundingClientRect()
    return rect.width >= 48 && rect.height >= 32
  })
  const svg = svgs.sort((a, b) => {
    const ra = a.getBoundingClientRect()
    const rb = b.getBoundingClientRect()
    return rb.width * rb.height - ra.width * ra.height
  })[0]
  if (svg) {
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement
      const rect = svg.getBoundingClientRect()
      if (!clone.getAttribute('xmlns')) {
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      }
      if (!clone.getAttribute('viewBox') && rect.width > 0 && rect.height > 0) {
        clone.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`)
      }
      clone.setAttribute('width', String(Math.round(rect.width || 320)))
      clone.setAttribute('height', String(Math.round(rect.height || 200)))
      const serialized = new XMLSerializer().serializeToString(clone)
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`
    } catch {
      return undefined
    }
  }

  return undefined
}

export interface ParsedBlockAttachmentPrompt {
  kind: 'figure' | 'mermaid'
  targetId: string
  title: string
  is3D: boolean
  userText: string
  thumbnailDataUrl?: string
}

const FIGURE_PROMPT_RE =
  /^\[Attached Figure — id: "([^"]+)", title: "([^"]*)"(, mode: 3D)?\](?:\nCurrent figure script:\n```[\s\S]*?```)?\n\n([\s\S]*)$/

const MERMAID_PROMPT_RE =
  /^\[Attached Mermaid diagram — blockId: "([^"]+)"\](?:\nCurrent Mermaid source:\n```mermaid[\s\S]*?```)?\n\n([\s\S]*)$/

/**
 * Strips the internal `[Attached Figure — id: ...]` / `[Attached Mermaid diagram — blockId: ...]`
 * prompt prefix used by the AI backend so chat bubbles only display the visual snapshot + user prompt.
 */
export function parseBlockAttachmentPrompt(rawText: string): ParsedBlockAttachmentPrompt | null {
  if (!rawText.startsWith('[Attached ')) return null

  const figMatch = FIGURE_PROMPT_RE.exec(rawText)
  if (figMatch) {
    const [, targetId, title, mode3d, userText] = figMatch
    return {
      kind: 'figure',
      targetId,
      title: title || (mode3d ? '3D Figure' : 'Figure'),
      is3D: Boolean(mode3d),
      userText: userText.trim(),
      thumbnailDataUrl: getBlockSnapshot(targetId),
    }
  }

  const mermaidMatch = MERMAID_PROMPT_RE.exec(rawText)
  if (mermaidMatch) {
    const [, targetId, userText] = mermaidMatch
    return {
      kind: 'mermaid',
      targetId,
      title: 'Mermaid diagram',
      is3D: false,
      userText: userText.trim(),
      thumbnailDataUrl: getBlockSnapshot(targetId),
    }
  }

  return null
}
