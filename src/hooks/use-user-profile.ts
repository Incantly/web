'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { useCurrentUser } from '@/components/product/SessionGate'
import {
  accountDeleteMachine,
  canConfirmAccountDelete,
  profileEditMachine,
  validateProfileName,
  type AccountDeleteState,
  type ProfileEditState,
} from '@/components/product/workspace/userProfileModel'
import { clearSensitiveBrowserStorage } from '@/hooks/use-sign-out'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { usersApi, usersKeys, type UserProfile } from '@/lib/api/users'
import { authClient } from '@/lib/auth-client'
import { displayName } from '@/lib/identity'
import { useMachine } from '@/lib/state-machine'

export type UserProfileValue = {
  profile: UserProfile | null
  currentName: string
  loading: boolean
  editState: ProfileEditState
  startEdit: () => void
  setDraft: (value: string) => void
  cancelEdit: () => void
  saveName: () => Promise<void>
  clearNotice: () => void
  deleteState: AccountDeleteState
  canConfirmDelete: boolean
  requestDelete: () => void
  setDeletePhrase: (phrase: string) => void
  cancelDelete: () => void
  confirmDelete: () => Promise<void>
}

/**
 * Self-scoped account profile management (`/v1/users/me`) backed by explicit
 * state machines for display name editing and permanent account deletion.
 */
export function useUserProfile(): UserProfileValue {
  const user = useCurrentUser()
  const client = useQueryClient()
  const { settingsOpen } = useWorkspaceUI()

  const query = useQuery({
    queryKey: usersKeys.me(user.id),
    queryFn: ({ signal }) => usersApi.getMe(signal),
    enabled: settingsOpen,
    staleTime: 60_000,
    meta: { silentErrors: true },
  })

  const currentName = query.data?.name?.trim() || displayName(user)

  const editMachine = useMachine(profileEditMachine, { tag: 'idle', notice: null, error: null })
  const deleteMachine = useMachine(accountDeleteMachine, { tag: 'idle', error: null })

  const startEdit = useCallback(() => {
    editMachine.dispatch({ type: 'START_EDIT', currentName })
  }, [editMachine.dispatch, currentName])

  const setDraft = useCallback((draft: string) => {
    editMachine.dispatch({ type: 'CHANGE_DRAFT', draft })
  }, [editMachine.dispatch])

  const cancelEdit = useCallback(() => {
    editMachine.abortEpoch()
    editMachine.dispatch({ type: 'CANCEL' })
  }, [editMachine.abortEpoch, editMachine.dispatch])

  const clearNotice = useCallback(() => {
    editMachine.dispatch({ type: 'CLEAR_NOTICE' })
  }, [editMachine.dispatch])

  const saveName = useCallback(async () => {
    const state = editMachine.state
    if (state.tag !== 'editing' && state.tag !== 'error') return
    const validation = validateProfileName(state.draft)
    editMachine.dispatch({ type: 'SUBMIT' })
    if (validation) return
    const trimmed = state.draft.trim()
    const run = editMachine.beginEpoch()
    try {
      const updated = await usersApi.updateMe({ name: trimmed })
      if (!run.isCurrent()) return
      client.setQueryData<UserProfile>(usersKeys.me(user.id), updated)
      void authClient.getSession({ fetchOptions: { cache: 'no-store' } }).catch(() => {})
      editMachine.dispatch({ type: 'SUCCEED' })
    } catch (failure) {
      if (!run.isCurrent()) return
      editMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [editMachine, client, user.id])

  const requestDelete = useCallback(() => {
    deleteMachine.dispatch({ type: 'REQUEST' })
  }, [deleteMachine.dispatch])

  const setDeletePhrase = useCallback((phrase: string) => {
    deleteMachine.dispatch({ type: 'CHANGE_PHRASE', phrase })
  }, [deleteMachine.dispatch])

  const cancelDelete = useCallback(() => {
    deleteMachine.dispatch({ type: 'CANCEL' })
  }, [deleteMachine.dispatch])

  const confirmDelete = useCallback(async () => {
    const state = deleteMachine.state
    if (state.tag !== 'confirming' && state.tag !== 'error') return
    if (!canConfirmAccountDelete(state.phrase)) return
    const run = deleteMachine.beginEpoch()
    deleteMachine.dispatch({ type: 'CONFIRM' })
    try {
      await usersApi.deleteMe()
      const data = await import('@/components/product/workspace/localNoteData')
      await data.clearLocalNoteData().catch(() => {})
      clearSensitiveBrowserStorage()
      client.clear()
      if (run.isCurrent()) deleteMachine.dispatch({ type: 'SUCCEED' })
      window.location.assign('/')
    } catch (failure) {
      if (!run.isCurrent()) return
      deleteMachine.dispatch({ type: 'FAIL', error: failure })
    }
  }, [deleteMachine, client])

  const canConfirmDelete = (deleteMachine.state.tag === 'confirming' || deleteMachine.state.tag === 'error')
    && canConfirmAccountDelete(deleteMachine.state.phrase)

  return useMemo<UserProfileValue>(() => ({
    profile: query.data ?? null,
    currentName,
    loading: query.isPending && query.fetchStatus !== 'idle',
    editState: editMachine.state,
    startEdit,
    setDraft,
    cancelEdit,
    saveName,
    clearNotice,
    deleteState: deleteMachine.state,
    canConfirmDelete,
    requestDelete,
    setDeletePhrase,
    cancelDelete,
    confirmDelete,
  }), [
    query.data,
    query.isPending,
    query.fetchStatus,
    currentName,
    editMachine.state,
    startEdit,
    setDraft,
    cancelEdit,
    saveName,
    clearNotice,
    deleteMachine.state,
    canConfirmDelete,
    requestDelete,
    setDeletePhrase,
    cancelDelete,
    confirmDelete,
  ])
}
