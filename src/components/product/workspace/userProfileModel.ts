import { defineMachine } from '../../../lib/state-machine'

export const PROFILE_NAME_MAX = 120
export const ACCOUNT_DELETE_PHRASE = 'DELETE'

/** Validates a profile display name, returning an error message or null when valid. */
export function validateProfileName(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return 'Enter a name.'
  if (trimmed.length > PROFILE_NAME_MAX) return `Name must be ${PROFILE_NAME_MAX} characters or fewer.`
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return 'Name contains invalid characters.'
  return null
}

export type ProfileEditState =
  | { readonly tag: 'idle'; readonly notice: string | null; readonly error: null }
  | { readonly tag: 'editing'; readonly draft: string; readonly error: string | null }
  | { readonly tag: 'saving'; readonly draft: string; readonly error: null }
  | { readonly tag: 'error'; readonly draft: string; readonly error: unknown }

export type ProfileEditEvent =
  | { readonly type: 'START_EDIT'; readonly currentName: string }
  | { readonly type: 'CHANGE_DRAFT'; readonly draft: string }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'SUBMIT' }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'FAIL'; readonly error: unknown }
  | { readonly type: 'CLEAR_NOTICE' }

/** Explicit state machine for editing the signed-in user's profile name. */
export const profileEditMachine = defineMachine<ProfileEditState, ProfileEditEvent>({
  name: 'profileEdit',
  transitions: {
    idle: { START_EDIT: ['editing'], CLEAR_NOTICE: ['idle'] },
    editing: { CHANGE_DRAFT: ['editing'], CANCEL: ['idle'], SUBMIT: ['saving', 'editing'] },
    saving: { SUCCEED: ['idle'], FAIL: ['error'] },
    error: { CHANGE_DRAFT: ['editing'], CANCEL: ['idle'], SUBMIT: ['saving', 'editing'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'START_EDIT':
        return { tag: 'editing', draft: event.currentName, error: null }
      case 'CHANGE_DRAFT':
        return { tag: 'editing', draft: event.draft, error: null }
      case 'CANCEL':
        return { tag: 'idle', notice: null, error: null }
      case 'SUBMIT': {
        if (state.tag !== 'editing' && state.tag !== 'error') return state
        const validation = validateProfileName(state.draft)
        if (validation) return { tag: 'editing', draft: state.draft, error: validation }
        return { tag: 'saving', draft: state.draft.trim(), error: null }
      }
      case 'SUCCEED':
        return { tag: 'idle', notice: 'Name updated.', error: null }
      case 'FAIL':
        return { tag: 'error', draft: state.tag === 'saving' ? state.draft : '', error: event.error }
      case 'CLEAR_NOTICE':
        return { tag: 'idle', notice: null, error: null }
      default:
        return state
    }
  },
})

export type AccountDeleteState =
  | { readonly tag: 'idle'; readonly error: null }
  | { readonly tag: 'confirming'; readonly phrase: string; readonly error: null }
  | { readonly tag: 'deleting'; readonly phrase: string; readonly error: null }
  | { readonly tag: 'deleted'; readonly error: null }
  | { readonly tag: 'error'; readonly phrase: string; readonly error: unknown }

export type AccountDeleteEvent =
  | { readonly type: 'REQUEST' }
  | { readonly type: 'CHANGE_PHRASE'; readonly phrase: string }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'CONFIRM' }
  | { readonly type: 'SUCCEED' }
  | { readonly type: 'FAIL'; readonly error: unknown }

export function canConfirmAccountDelete(phrase: string): boolean {
  return phrase.trim() === ACCOUNT_DELETE_PHRASE
}

/**
 * Explicit state machine for permanent account deletion (`DELETE /v1/users/me`).
 * Refuses `CANCEL` while `deleting` and refuses `CONFIRM` unless the confirmation phrase matches.
 */
export const accountDeleteMachine = defineMachine<AccountDeleteState, AccountDeleteEvent>({
  name: 'accountDelete',
  transitions: {
    idle: { REQUEST: ['confirming'] },
    confirming: { CHANGE_PHRASE: ['confirming'], CANCEL: ['idle'], CONFIRM: ['deleting', 'confirming'] },
    deleting: { SUCCEED: ['deleted'], FAIL: ['error'] },
    deleted: {},
    error: { CHANGE_PHRASE: ['confirming'], CANCEL: ['idle'], CONFIRM: ['deleting', 'confirming'] },
  },
  reduce(state, event) {
    switch (event.type) {
      case 'REQUEST':
        return { tag: 'confirming', phrase: '', error: null }
      case 'CHANGE_PHRASE':
        return { tag: 'confirming', phrase: event.phrase, error: null }
      case 'CANCEL':
        return { tag: 'idle', error: null }
      case 'CONFIRM': {
        if (state.tag !== 'confirming' && state.tag !== 'error') return state
        if (!canConfirmAccountDelete(state.phrase)) return { tag: 'confirming', phrase: state.phrase, error: null }
        return { tag: 'deleting', phrase: state.phrase, error: null }
      }
      case 'SUCCEED':
        return { tag: 'deleted', error: null }
      case 'FAIL':
        return { tag: 'error', phrase: state.tag === 'deleting' ? state.phrase : '', error: event.error }
      default:
        return state
    }
  },
})
