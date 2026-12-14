'use client'

import { useMemo, useRef } from 'react'
import { apiErrorMessage } from '@/lib/api/errors'
import { figuresApi } from '@/lib/api/figures'
import type { DocumentFigureHost, DocumentFigureRecord } from '@/lib/document-editor/figureHost'

/**
 * Connects `DocumentFiguresProvider` to `/v1/figures` with an in-memory read-through
 * cache so NodeView re-mounts do not repeatedly refetch unchanged figures.
 */
export function useServerFigureHost(noteId: string | undefined): DocumentFigureHost {
  const cacheRef = useRef<Map<string, DocumentFigureRecord>>(new Map())

  return useMemo<DocumentFigureHost>(() => ({
    async create(input, options) {
      const record = await figuresApi.create(
        {
          ...input,
          noteId: input.noteId ?? noteId,
        },
        options?.signal,
      )
      cacheRef.current.set(record.id, record)
      return record
    },
    async load(figureId, options) {
      const cached = cacheRef.current.get(figureId)
      if (cached) return cached
      const record = await figuresApi.get(figureId, options?.signal)
      cacheRef.current.set(record.id, record)
      return record
    },
    async update(figureId, patch, options) {
      const record = await figuresApi.update(figureId, patch, options?.signal)
      cacheRef.current.set(record.id, record)
      return record
    },
    describeError: (error) => apiErrorMessage(error),
  }), [noteId])
}
