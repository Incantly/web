import { describe, expect, it } from 'vitest'
import { transition } from '../../../lib/state-machine'
import {
  ACCOUNT_DELETE_PHRASE,
  accountDeleteMachine,
  canConfirmAccountDelete,
  profileEditMachine,
  validateProfileName,
} from './userProfileModel'

describe('validateProfileName', () => {
  it('accepts valid names and rejects empty, overlong, or control-character strings', () => {
    expect(validateProfileName('Ada Lovelace')).toBeNull()
    expect(validateProfileName('   ')).toMatch(/Enter a name/)
    expect(validateProfileName('a'.repeat(121))).toMatch(/120/)
    expect(validateProfileName('Ada\u0000')).toMatch(/invalid/i)
  })
})

describe('profileEditMachine', () => {
  it('moves through idle -> editing -> saving -> idle with notice', () => {
    let state = transition(profileEditMachine, { tag: 'idle', notice: null, error: null }, { type: 'START_EDIT', currentName: 'Ada' })
    expect(state).toEqual({ tag: 'editing', draft: 'Ada', error: null })

    state = transition(profileEditMachine, state, { type: 'CHANGE_DRAFT', draft: '  Grace  ' })
    state = transition(profileEditMachine, state, { type: 'SUBMIT' })
    expect(state).toEqual({ tag: 'saving', draft: 'Grace', error: null })

    // Refuses CANCEL while saving
    expect(transition(profileEditMachine, state, { type: 'CANCEL' })).toBe(state)

    state = transition(profileEditMachine, state, { type: 'SUCCEED' })
    expect(state).toEqual({ tag: 'idle', notice: 'Name updated.', error: null })
  })

  it('stays in editing with validation error on blank submit', () => {
    let state = transition(profileEditMachine, { tag: 'idle', notice: null, error: null }, { type: 'START_EDIT', currentName: '' })
    state = transition(profileEditMachine, state, { type: 'SUBMIT' })
    expect(state.tag).toBe('editing')
    expect(state.error).toMatch(/Enter a name/)
  })
})

describe('accountDeleteMachine', () => {
  it('requires exact DELETE phrase and refuses CANCEL while deleting', () => {
    expect(canConfirmAccountDelete('delete')).toBe(false)
    expect(canConfirmAccountDelete(ACCOUNT_DELETE_PHRASE)).toBe(true)

    let state = transition(accountDeleteMachine, { tag: 'idle', error: null }, { type: 'REQUEST' })
    expect(state).toEqual({ tag: 'confirming', phrase: '', error: null })

    // Wrong phrase stays confirming
    state = transition(accountDeleteMachine, state, { type: 'CHANGE_PHRASE', phrase: 'DEL' })
    state = transition(accountDeleteMachine, state, { type: 'CONFIRM' })
    expect(state.tag).toBe('confirming')

    // Exact phrase enters deleting
    state = transition(accountDeleteMachine, state, { type: 'CHANGE_PHRASE', phrase: 'DELETE' })
    state = transition(accountDeleteMachine, state, { type: 'CONFIRM' })
    expect(state.tag).toBe('deleting')

    // Refuses CANCEL while deleting
    expect(transition(accountDeleteMachine, state, { type: 'CANCEL' })).toBe(state)

    state = transition(accountDeleteMachine, state, { type: 'SUCCEED' })
    expect(state.tag).toBe('deleted')
  })
})
