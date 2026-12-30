'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { useNavigation } from '@/hooks/use-navigation'
import { apiErrorMessage } from '@/lib/api/errors'
import { figuresApi, type FigureDto } from '@/lib/api/figures'
import type {
  CreateDocumentFigureInput,
  DocumentFigureHost,
  DocumentFigureRecord,
  UpdateDocumentFigureInput,
} from '@/lib/document-editor/figureHost'

export const figureQueryKey = (figureId: string) => ['figure', figureId] as const

export type FiguresValue = {
  /** Server-backed host for `DocumentFiguresProvider`, synced with React Query cache. */
  host: DocumentFigureHost
  createFigure: (input: CreateDocumentFigureInput, signal?: AbortSignal) => Promise<DocumentFigureRecord>
  loadFigure: (figureId: string, signal?: AbortSignal) => Promise<DocumentFigureRecord>
  updateFigure: (figureId: string, patch: UpdateDocumentFigureInput, signal?: AbortSignal) => Promise<DocumentFigureRecord>
}

export const FiguresContext = createFeatureContext<FiguresValue>('Figures')

/** `/v1/figures`: Solutus figure persistence and AI drawing backed by React Query. Runs once in `FiguresProvider`. */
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
      signal?: AbortSignal,
    ): Promise<DocumentFigureRecord> => {
      const record = await figuresApi.create(
        {
          ...input,
          noteId: input.noteId ?? activeNoteIdRef.current ?? undefined,
        },
        signal,
      )
      client.setQueryData<FigureDto>(figureQueryKey(record.id), record)
      return record
    }

    const loadFigure = async (
      figureId: string,
    ): Promise<DocumentFigureRecord> => {
      return client.fetchQuery({
        queryKey: figureQueryKey(figureId),
        queryFn: ({ signal: querySignal }) => figuresApi.get(figureId, querySignal),
        staleTime: 10 * 60_000,
      })
    }

    const peekFigure = (figureId: string): DocumentFigureRecord | undefined => {
      return client.getQueryData<FigureDto>(figureQueryKey(figureId))
    }

    const updateFigure = async (
      figureId: string,
      patch: UpdateDocumentFigureInput,
      signal?: AbortSignal,
    ): Promise<DocumentFigureRecord> => {
      const record = await figuresApi.update(figureId, patch, signal)
      client.setQueryData<FigureDto>(figureQueryKey(record.id), record)
      return record
    }

    const host: DocumentFigureHost = {
      create: (input, options) => createFigure(input, options?.signal),
      load: (figureId) => loadFigure(figureId),
      peek: (figureId) => peekFigure(figureId),
      update: (figureId, patch, options) => updateFigure(figureId, patch, options?.signal),
      remove: async (figureId, options) => {
        await figuresApi.remove(figureId, options?.signal)
        client.removeQueries({ queryKey: figureQueryKey(figureId) })
      },
      describeError: (error) => apiErrorMessage(error),
    }

    return { host, createFigure, loadFigure, updateFigure }
  }, [client])
}

/** `/v1/figures`: shared figure persistence & AI drawing host. Must be used inside `WorkspaceProviders`. */
export function useFigures(): FiguresValue {
  return useFeatureContext(FiguresContext)
}
