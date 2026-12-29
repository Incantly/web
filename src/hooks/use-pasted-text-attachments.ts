'use client'

import { useCallback, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { bindingsApi } from '@/lib/api/bindings'
import { apiErrorMessage } from '@/lib/api/errors'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { libraryApi } from '@/lib/api/library'

export const LONG_PASTE_THRESHOLD = 1_500

export type PastedTextAttachment = {
  id: string
  filename: string
  charCount: number
  lineCount: number
  status: 'attaching' | 'attached' | 'error'
  sourceId?: string
  boundToNote?: boolean
  error?: string
}

function deriveFilename(text: string, index: number): string {
  const firstLine = text
    .split('\n')
    .map((line) => line.replace(/^#+\s*/, '').trim())
    .find((line) => line.length >= 3)
  if (!firstLine) return `pasted-text-${index}.txt`
  const slug = firstLine
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  return slug ? `${slug}.txt` : `pasted-text-${index}.txt`
}

export function formatPastedFilesNote(files: readonly PastedTextAttachment[]): string {
  const ready = files.filter((f) => f.status === 'attached')
  if (!ready.length) return ''
  const names = ready.map((f) => f.filename).join(', ')
  return `[Attached text ${ready.length === 1 ? 'file' : 'files'} added to this note: ${names}]`
}

/**
 * Turns long pasted text (>= 1,500 chars) into a `.txt` TEXT Source in the Library,
 * automatically pinned to the active note's context bindings so the AI can read it cleanly.
 */
export function usePastedTextAttachments(options: { noteId?: string | null; spaceId?: string | null }) {
  const { noteId, spaceId } = options
  const client = useQueryClient()
  const [files, setFiles] = useState<PastedTextAttachment[]>([])
  const counterRef = useRef(0)

  const attachPastedText = useCallback(
    async (rawText: string) => {
      const text = rawText.trim()
      if (!text) return
      counterRef.current += 1
      const id = `paste_${Date.now()}_${counterRef.current}`
      const filename = deriveFilename(text, counterRef.current)
      const lineCount = text.split('\n').length
      const entry: PastedTextAttachment = {
        id,
        filename,
        charCount: text.length,
        lineCount,
        status: 'attaching',
      }
      setFiles((prev) => [...prev, entry])

      try {
        const created = await libraryApi.createSource(
          {
            kind: 'PASTED_TEXT',
            title: filename,
            text,
            sensitivity: 'PUBLIC',
            ...(spaceId ? { spaceIds: [spaceId] } : {}),
          },
          newIdempotencyKey(),
        )
        let boundToNote = false
        if (noteId) {
          await bindingsApi.put(noteId, created.id, {
            type: 'PINNED',
            revisionPolicy: 'TRACK_LATEST',
            priority: 1,
          })
          boundToNote = true
        }
        void client.invalidateQueries({ queryKey: ['library'] })
        void client.invalidateQueries({ queryKey: ['sources'] })
        if (noteId) void client.invalidateQueries({ queryKey: ['note-bindings', noteId] })
        setFiles((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, status: 'attached', sourceId: created.id, boundToNote }
              : item,
          ),
        )
      } catch (err) {
        setFiles((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, status: 'error', error: apiErrorMessage(err) }
              : item,
          ),
        )
      }
    },
    [client, noteId, spaceId],
  )

  const removePastedFile = useCallback(
    (id: string) => {
      setFiles((prev) => {
        const target = prev.find((item) => item.id === id)
        if (target?.sourceId && noteId && target.boundToNote) {
          void bindingsApi.remove(noteId, target.sourceId).catch(() => undefined)
        }
        return prev.filter((item) => item.id !== id)
      })
    },
    [noteId],
  )

  const clearPastedFiles = useCallback(() => {
    setFiles([])
  }, [])

  const hasAttaching = files.some((f) => f.status === 'attaching')
  const hasReady = files.some((f) => f.status === 'attached')

  return {
    pastedFiles: files,
    attachPastedText,
    removePastedFile,
    clearPastedFiles,
    hasAttaching,
    hasReady,
  }
}
