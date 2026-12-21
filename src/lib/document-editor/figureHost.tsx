import { createContext, useContext, type ReactNode } from 'react'

export const SOLUTUS_SDK_VERSION = '0.1.0'
export const DEFAULT_FIGURE_HEIGHT = 320

export interface DocumentFigureRecord {
  id: string
  noteId: string | null
  sdkVersion: string
  mode: string
  script: string
  height: number
  axes: boolean
  grid: boolean
  lockViewport: boolean
  layout: string
  title: string | null
  caption: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateDocumentFigureInput {
  noteId?: string
  sdkVersion?: string
  mode?: string
  script?: string
  height?: number
  axes?: boolean
  grid?: boolean
  lockViewport?: boolean
  layout?: 'full' | 'half'
  title?: string | null
  caption?: string | null
}

export interface UpdateDocumentFigureInput {
  sdkVersion?: string
  mode?: string
  script?: string
  height?: number
  axes?: boolean
  grid?: boolean
  lockViewport?: boolean
  layout?: 'full' | 'half'
  title?: string | null
  caption?: string | null
}

export interface DrawDocumentFigureInput {
  prompt: string
  mode?: string
  before?: string
  after?: string
}

/**
 * What the editor needs from a Solutus figure backend: create, load, and update
 * figure payloads (`mode`, `script`, `height`). Canonical documents store only the
 * `figureId` reference and display metadata; scripts live behind this host.
 */
export interface DocumentFigureHost {
  create(input: CreateDocumentFigureInput, options?: { signal?: AbortSignal }): Promise<DocumentFigureRecord>
  load(figureId: string, options?: { signal?: AbortSignal }): Promise<DocumentFigureRecord>
  update(figureId: string, patch: UpdateDocumentFigureInput, options?: { signal?: AbortSignal }): Promise<DocumentFigureRecord>
  remove?(figureId: string, options?: { signal?: AbortSignal }): Promise<void>
  draw?(figureId: string, input: DrawDocumentFigureInput, options?: { signal?: AbortSignal }): Promise<DocumentFigureRecord>
  describeError?(error: unknown): string
}

/** In-memory fallback host for offline, local, and test editors when no server provider is mounted. */
export function memoryFigureHost(): DocumentFigureHost {
  const store = new Map<string, DocumentFigureRecord>()
  let counter = 0
  return {
    async create(input) {
      const now = new Date().toISOString()
      const record: DocumentFigureRecord = {
        id: `fig_local_${Date.now()}_${++counter}`,
        noteId: input.noteId ?? null,
        sdkVersion: input.sdkVersion ?? SOLUTUS_SDK_VERSION,
        mode: input.mode ?? 'figure',
        script: input.script ?? '',
        height: input.height ?? DEFAULT_FIGURE_HEIGHT,
        axes: input.axes ?? true,
        grid: input.grid ?? true,
        lockViewport: input.lockViewport ?? false,
        layout: input.layout ?? 'full',
        title: input.title ?? null,
        caption: input.caption ?? null,
        createdAt: now,
        updatedAt: now,
      }
      store.set(record.id, record)
      return record
    },
    async load(figureId) {
      const existing = store.get(figureId)
      if (!existing) throw new Error('FIGURE_NOT_FOUND')
      return existing
    },
    async update(figureId, patch) {
      const existing = store.get(figureId)
      if (!existing) throw new Error('FIGURE_NOT_FOUND')
      const next: DocumentFigureRecord = {
        ...existing,
        ...(patch.sdkVersion !== undefined ? { sdkVersion: patch.sdkVersion } : {}),
        ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
        ...(patch.script !== undefined ? { script: patch.script } : {}),
        ...(patch.height !== undefined ? { height: patch.height } : {}),
        ...(patch.axes !== undefined ? { axes: patch.axes } : {}),
        ...(patch.grid !== undefined ? { grid: patch.grid } : {}),
        ...(patch.lockViewport !== undefined ? { lockViewport: patch.lockViewport } : {}),
        ...(patch.layout !== undefined ? { layout: patch.layout } : {}),
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.caption !== undefined ? { caption: patch.caption } : {}),
        updatedAt: new Date().toISOString(),
      }
      store.set(figureId, next)
      return next
    },
    async remove(figureId) {
      store.delete(figureId)
    },
  }
}

const FigureHostContext = createContext<DocumentFigureHost | null>(null)

let localHost: DocumentFigureHost | null = null
const fallbackHost = () => (localHost ??= memoryFigureHost())

let activeHost: DocumentFigureHost | null = null

export function DocumentFiguresProvider({ host, children }: { host: DocumentFigureHost; children: ReactNode }) {
  activeHost = host
  return <FigureHostContext.Provider value={host}>{children}</FigureHostContext.Provider>
}

export function useDocumentFigureHost(): DocumentFigureHost | null {
  return useContext(FigureHostContext)
}

/** The provided figure host, or an in-memory store when no provider is mounted. */
export function useFigureHostOrLocal(): DocumentFigureHost {
  return useContext(FigureHostContext) ?? fallbackHost()
}

/** Active host for imperative editor commands (such as slash-menu figure insertion). */
export function getFigureHostOrLocal(): DocumentFigureHost {
  return activeHost ?? fallbackHost()
}
