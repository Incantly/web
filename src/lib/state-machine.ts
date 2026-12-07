import { useCallback, useEffect, useReducer, useRef } from 'react'

export type MachineState = { readonly tag: string }
export type MachineEvent = { readonly type: string }

export type TransitionTable<S extends MachineState, E extends MachineEvent> = {
  readonly [Tag in S['tag']]: Partial<Record<E['type'], readonly S['tag'][]>>
}

export interface MachineSpec<S extends MachineState, E extends MachineEvent> {
  readonly name: string
  readonly transitions: TransitionTable<S, E>
  readonly reduce: (state: S, event: E) => S
}

export function defineMachine<S extends MachineState, E extends MachineEvent>(
  spec: MachineSpec<S, E>,
): MachineSpec<S, E> {
  return spec
}

/**
 * Pure, explicit state transition:
 * - Refuses any event not declared in `spec.transitions[state.tag]`.
 * - Asserts the reduced state's `tag` is in the declared target list.
 * Never mutates state on an invalid or stale event.
 */
export function transition<S extends MachineState, E extends MachineEvent>(
  spec: MachineSpec<S, E>,
  state: S,
  event: E,
): S {
  const row = spec.transitions[state.tag as S['tag']]
  const allowed = row?.[event.type as E['type']]
  if (!allowed || allowed.length === 0) return state
  const next = spec.reduce(state, event)
  if (!allowed.includes(next.tag)) {
    throw new Error(
      `[${spec.name}] Invalid transition ${state.tag} --(${event.type})--> ${next.tag} (allowed: ${allowed.join(', ')})`,
    )
  }
  return next
}

export function canTransition<S extends MachineState, E extends MachineEvent>(
  spec: MachineSpec<S, E>,
  state: S,
  eventType: E['type'],
): boolean {
  const row = spec.transitions[state.tag as S['tag']]
  const allowed = row?.[eventType]
  return Boolean(allowed && allowed.length > 0)
}

export type ConfirmActionState =
  | { readonly tag: 'idle'; readonly error: unknown }
  | { readonly tag: 'confirming'; readonly error: null }
  | { readonly tag: 'working'; readonly error: null }
  | { readonly tag: 'failed'; readonly error: unknown }

export type ConfirmActionEvent =
  | { readonly type: 'REQUEST' }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'CONFIRM' }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'FAIL'; readonly error: unknown }
  | { readonly type: 'CLEAR_ERROR' }

/**
 * Reusable explicit state machine for confirmed mutations (archive, delete, submit, regenerate).
 * Refuses `CANCEL` while `working` so a modal `onClose` firing right after `onConfirm` cannot
 * clobber an in-flight request or enable double-submits.
 */
export const confirmActionMachine = defineMachine<ConfirmActionState, ConfirmActionEvent>({
  name: 'confirmAction',
  transitions: {
    idle: { REQUEST: ['confirming'], CLEAR_ERROR: ['idle'] },
    confirming: { CANCEL: ['idle'], CONFIRM: ['working'] },
    working: { SUCCEED: ['idle'], FAIL: ['failed'] },
    failed: { REQUEST: ['confirming'], CANCEL: ['idle'], CLEAR_ERROR: ['idle'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'REQUEST':
        return { tag: 'confirming', error: null }
      case 'CANCEL':
      case 'SUCCEED':
      case 'CLEAR_ERROR':
        return { tag: 'idle', error: null }
      case 'CONFIRM':
        return { tag: 'working', error: null }
      case 'FAIL':
        return { tag: 'failed', error: event.error }
      default:
        return state
    }
  },
})

/**
 * React hook binding an explicit `MachineSpec` with an automatic async epoch +
 * `AbortController` guard so responses resolving after unmount, reset, or
 * newer requests are dropped before reaching `dispatch`.
 */
export function useMachine<S extends MachineState, E extends MachineEvent>(
  spec: MachineSpec<S, E>,
  initialState: S | (() => S),
) {
  const [state, rawDispatch] = useReducer(
    (current: S, event: E) => transition(spec, current, event),
    undefined,
    () => (typeof initialState === 'function' ? (initialState as () => S)() : initialState),
  )
  const mounted = useRef(true)
  const epoch = useRef(0)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      epoch.current += 1
      controller.current?.abort()
      controller.current = null
    }
  }, [])

  const dispatch = useCallback((event: E) => {
    if (!mounted.current) return
    rawDispatch(event)
  }, [])

  /** Starts a new cancellable async epoch, aborting any previous in-flight run. */
  const beginEpoch = useCallback(() => {
    epoch.current += 1
    const run = epoch.current
    controller.current?.abort()
    const next = new AbortController()
    controller.current = next
    return {
      signal: next.signal,
      isCurrent: () => mounted.current && epoch.current === run && !next.signal.aborted,
    }
  }, [])

  const abortEpoch = useCallback(() => {
    epoch.current += 1
    controller.current?.abort()
    controller.current = null
  }, [])

  return { state, dispatch, beginEpoch, abortEpoch }
}
