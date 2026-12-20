'use client'

import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import { previewLines } from '@/components/product/workspace/notePreviewModel'
import { checkpointQuery } from '@/lib/notes/noteOpenCache'

/** The first lines of a note for its card, read from the same cached checkpoint a note open uses. */
export function useNotePreview(noteId: string) {
  const user = useCurrentUser()
  const query = useQuery({ ...checkpointQuery(user.id, noteId), staleTime: 60_000 })
  const lines = useMemo(() => previewLines(query.data?.document), [query.data])
  return { lines, loading: query.isPending }
}
