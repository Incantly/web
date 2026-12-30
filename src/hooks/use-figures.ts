'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useNavigation } from '@/hooks/use-navigation'
import { apiErrorMessage } from '@/lib/api/errors'
import {
  DEFAULT_FIGURE_HEIGHT,
  SOLUTUS_SDK_VERSION,
  type CreateDocumentFigureInput,
  type DocumentFigureHost,
  type DocumentFigureRecord,
  type UpdateDocumentFigureInput,
} from '@/lib/document-editor/figureHost'

export const figureQueryKey = (figureId: string) => ['figure', figureId] as const

export type FiguresValue = {
  /** Local/inline figure host for `DocumentFiguresProvider`, backed by React Query cache (zero /v1/figures HTTP calls). */
  host: DocumentFigureHost
  createFigure: (input: CreateDocumentFigureInput, signal?: AbortSignal) => Promise<DocumentFigureRecord>
  loadFigure: (figureId: string, signal?: AbortSignal) => Promise<DocumentFigureRecord>
  updateFigure: (figureId: string, patch: UpdateDocumentFigureInput, signal?: AbortSignal) => Promise<DocumentFigureRecord>
}

export const FiguresContext = createFeatureContext<FiguresValue>('Figures')

function newFigureId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fig_${crypto.randomUUID()}`
  }
  return `fig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

/** Inline Solutus figure host: figures are stored directly in the note's JSON (`FigureNode.attrs.spec`). */
export function useFiguresState(): FiguresValue {
  const client = useQueryClient()
  const { activeNoteId } = useNavigation()
  const activeNoteIdRef = useRef(activeNoteId)
  useEffect(() => {
    activeNoteIdRef.current = activeNoteId
  }, [activeNoteId])

  return useMemo<FiguresValue>(() => {
    const createFigure = async (
      input: CreateDocumentFigureInput,
    ): Promise<DocumentFigureRecord> => {
      const now = new Date().toISOString()
      const record: DocumentFigureRecord = {
        id: newFigureId(),
        noteId: input.noteId ?? activeNoteIdRef.current ?? null,
        sdkVersion: input.sdkVersion ?? SOLUTUS_SDK_VERSION,
        mode: input.mode ?? 'figure',
        script: input.script ?? '',
        height: input.height ?? DEFAULT_FIGURE_HEIGHT,
        axes: input.axes ?? true,
        grid: input.grid ?? true,
        lockViewport: input.lockViewport ?? false,
        layout: input.layout === 'half' ? 'half' : 'full',
        title: input.title ?? null,
        caption: input.caption ?? null,
        createdAt: now,
        updatedAt: now,
      }
      client.setQueryData<DocumentFigureRecord>(figureQueryKey(record.id), record)
      return record
    }

    const loadFigure = async (figureId: string): Promise<DocumentFigureRecord> => {
      const cached = client.getQueryData<DocumentFigureRecord>(figureQueryKey(figureId))
      if (cached) return cached
      throw new Error('This figure has no inline data yet.')
    }

    const peekFigure = (figureId: string): DocumentFigureRecord | undefined => {
      return client.getQueryData<DocumentFigureRecord>(figureQueryKey(figureId))
    }

    const updateFigure = async (
      figureId: string,
      patch: UpdateDocumentFigureInput,
    ): Promise<DocumentFigureRecord> => {
      const now = new Date().toISOString()
      const existing = client.getQueryData<DocumentFigureRecord>(figureQueryKey(figureId))
      const record: DocumentFigureRecord = {
        id: figureId,
        noteId: existing?.noteId ?? activeNoteIdRef.current ?? null,
        sdkVersion: patch.sdkVersion ?? existing?.sdkVersion ?? SOLUTUS_SDK_VERSION,
        mode: patch.mode ?? existing?.mode ?? 'figure',
        script: patch.script ?? existing?.script ?? '',
        height: patch.height ?? existing?.height ?? DEFAULT_FIGURE_HEIGHT,
        axes: patch.axes ?? existing?.axes ?? true,
        grid: patch.grid ?? existing?.grid ?? true,
        lockViewport: patch.lockViewport ?? existing?.lockViewport ?? false,
        layout: patch.layout ?? existing?.layout ?? 'full',
        title: patch.title !== undefined ? patch.title : (existing?.title ?? null),
        caption: patch.caption !== undefined ? patch.caption : (existing?.caption ?? null),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      client.setQueryData<DocumentFigureRecord>(figureQueryKey(figureId), record)
      return record
    }

    const host: DocumentFigureHost = {
      create: (input) => createFigure(input),
      load: (figureId) => loadFigure(figureId),
      peek: (figureId) => peekFigure(figureId),
      cache: (record) => {
        client.setQueryData<DocumentFigureRecord>(figureQueryKey(record.id), record)
      },
      update: (figureId, patch) => updateFigure(figureId, patch),
      remove: async (figureId) => {
        client.removeQueries({ queryKey: figureQueryKey(figureId) })
      },
      describeError: (error) => apiErrorMessage(error),
    }

    return { host, createFigure, loadFigure, updateFigure }
  }, [client])
}

/** Shared inline figure host. Must be used inside `WorkspaceProviders`. */
export function useFigures(): FiguresValue {
  return useFeatureContext(FiguresContext)
}
