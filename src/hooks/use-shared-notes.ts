'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import { createFeatureContext, useFeatureContext } from '@/components/product/features/createFeatureContext'
import { sharedWithMeKey, useSharedWithMeList } from '@/components/product/workspace/useNotes'
import type { ListStatus } from '@/components/product/workspace/views'
import { useNavigation } from '@/hooks/use-navigation'
import type { SharedWithMeItemDto } from '@/lib/api/notes'
import { sharingApi } from '@/lib/api/sharing'

export type SharedNotesValue = {
  shared: SharedWithMeItemDto[]
  status: ListStatus
  /** Leave / remove a note shared with the caller (`DELETE /v1/notes/:noteId/grants/:grantId`). */
  leaveSharedNote: (noteId: string, grantId: string) => Promise<void>
}

export const SharedNotesContext = createFeatureContext<SharedNotesValue>('SharedNotes')

/** `GET /v1/notes/shared-with-me`: notes others shared with the caller. Runs once, in `SharedNotesProvider`. */
export function useSharedNotesState(): SharedNotesValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { activeNoteId, navigate } = useNavigation()
  const activeNoteIdRef = useRef(activeNoteId)
  useEffect(() => { activeNoteIdRef.current = activeNoteId }, [activeNoteId])
  const query = useSharedWithMeList(user.id)
  const { isPending, isError, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = query
  const leave = useMutation({
    mutationFn: ({ noteId, grantId }: { noteId: string; grantId: string }) =>
      sharingApi.revokeGrant(noteId, grantId),
  })

  const leaveSharedNote = useCallback(async (noteId: string, grantId: string) => {
    await leave.mutateAsync({ noteId, grantId })
    void client.invalidateQueries({ queryKey: sharedWithMeKey(user.id) })
    void client.invalidateQueries({ queryKey: ['note-collaborators', noteId] })
    if (activeNoteIdRef.current === noteId) navigate('shared')
  }, [leave, client, user.id, navigate])

  return useMemo<SharedNotesValue>(() => ({
    shared: query.shared,
    status: { loading: isPending, error: isError ? error : null, retry: () => void refetch(), hasMore: hasNextPage, loadMore: () => void fetchNextPage(), loadingMore: isFetchingNextPage },
    leaveSharedNote,
  }), [query.shared, isPending, isError, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, leaveSharedNote])
}

/** `GET /v1/notes/shared-with-me`: notes others shared with the caller. Must be used inside `WorkspaceProviders`. */
export function useSharedNotes(): SharedNotesValue {
  return useFeatureContext(SharedNotesContext)
}
