'use client'

import { useContext } from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import { authClient } from '@/lib/auth-client'
import { defineMachine, useMachine } from '@/lib/state-machine'

type SignOutState =
  | { tag: 'idle'; error: unknown }
  | { tag: 'checking' }
  | { tag: 'confirming' }
  | { tag: 'signing_out' }

type SignOutEvent =
  | { type: 'START' }
  | { type: 'NEED_CONFIRM' }
  | { type: 'CANCEL' }
  | { type: 'PROCEED' }
  | { type: 'DONE' }
  | { type: 'FAIL'; error: unknown }

const signOutMachine = defineMachine<SignOutState, SignOutEvent>({
  name: 'sign-out',
  transitions: {
    idle: { START: ['checking'] },
    checking: { NEED_CONFIRM: ['confirming'], PROCEED: ['signing_out'], FAIL: ['idle'] },
    confirming: { CANCEL: ['idle'], PROCEED: ['signing_out'] },
    signing_out: { DONE: ['idle'], FAIL: ['idle'] },
  },
  reduce(state, event) {
    if (event.type === 'START') return { tag: 'checking' }
    if (event.type === 'NEED_CONFIRM') return { tag: 'confirming' }
    if (event.type === 'CANCEL') return { tag: 'idle', error: null }
    if (event.type === 'PROCEED') return { tag: 'signing_out' }
    if (event.type === 'DONE') return { tag: 'idle', error: null }
    if (event.type === 'FAIL') return { tag: 'idle', error: event.error }
    return state
  },
})

export function clearSensitiveBrowserStorage() {
  try {
    const toRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i)
      if (key?.startsWith('incantly:assistant:')) toRemove.push(key)
    }
    for (const key of toRemove) sessionStorage.removeItem(key)
  } catch { /* storage blocked */ }
  try {
    const toRemove: string[] = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key && (key.startsWith('incantly:imports') || key.startsWith('incantly:assistant:'))) {
        toRemove.push(key)
      }
    }
    for (const key of toRemove) localStorage.removeItem(key)
  } catch { /* storage blocked */ }
}

/**
 * Explicit state-machine sign-out that checks for unsaved notes first, clears
 * all local note copies, React Query caches, and sensitive browser storage so
 * no data leaks across account switches on shared devices.
 */
export function useSignOut(after: () => void | Promise<unknown>) {
  const queryClient = useContext(QueryClientContext)
  const { state, dispatch, beginEpoch } = useMachine(signOutMachine, { tag: 'idle', error: null })

  async function finish(isCurrent: () => boolean) {
    dispatch({ type: 'PROCEED' })
    try {
      const result = await authClient.signOut()
      if (result.error) throw new Error('sign-out failed')
      const data = await import('@/components/product/workspace/localNoteData')
      await data.clearLocalNoteData()
      clearSensitiveBrowserStorage()
      queryClient?.clear()
      await after()
      if (isCurrent()) dispatch({ type: 'DONE' })
    } catch (cause) {
      if (isCurrent()) dispatch({ type: 'FAIL', error: cause ?? new Error('sign-out failed') })
    }
  }

  const signOut = () => {
    if (state.tag !== 'idle') return
    const { isCurrent } = beginEpoch()
    dispatch({ type: 'START' })
    void (async () => {
      try {
        const userId = (await authClient.getSession()).data?.user?.id
        if (!isCurrent()) return
        if (userId) {
          const data = await import('@/components/product/workspace/localNoteData')
          if (await data.unsavedNoteWorkBeforeSignOut(userId)) {
            if (isCurrent()) dispatch({ type: 'NEED_CONFIRM' })
            return
          }
        }
        await finish(isCurrent)
      } catch (cause) {
        if (isCurrent()) dispatch({ type: 'FAIL', error: cause ?? new Error('sign-out failed') })
      }
    })()
  }

  const confirm = () => {
    if (state.tag !== 'confirming') return
    const { isCurrent } = beginEpoch()
    void finish(isCurrent)
  }

  const cancel = () => dispatch({ type: 'CANCEL' })

  return {
    pending: state.tag === 'checking' || state.tag === 'signing_out',
    error: state.tag === 'idle' ? state.error : null,
    confirming: state.tag === 'confirming',
    signOut,
    confirm,
    cancel,
  }
}
