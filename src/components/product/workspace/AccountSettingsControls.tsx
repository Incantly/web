'use client'

import { useEffect, useId, useRef } from 'react'
import type { UserProfileValue } from '@/hooks/use-user-profile'
import { apiErrorMessage } from '@/lib/api/errors'
import { ACCOUNT_DELETE_PHRASE, PROFILE_NAME_MAX } from './userProfileModel'
import { buttonDanger, buttonPrimary, buttonSecondary, inputClass, labelClass } from './ui'

export function ProfileNameControl({ profile }: { profile: UserProfileValue }) {
  const { currentName, editState, startEdit, setDraft, cancelEdit, saveName, clearNotice } = profile
  const inputId = useId()

  if (editState.tag === 'idle') {
    return <div className="flex flex-wrap items-center gap-3">
      <span className="min-w-0 break-words text-sm text-muted">{currentName}</span>
      {editState.notice ? <span role="status" className="text-xs font-medium text-accent">{editState.notice}</span> : null}
      <button type="button" onClick={() => { clearNotice(); startEdit() }} className={buttonSecondary}>Edit</button>
    </div>
  }

  const saving = editState.tag === 'saving'
  const errorMessage = editState.tag === 'editing'
    ? editState.error
    : editState.tag === 'error'
      ? apiErrorMessage(editState.error)
      : null

  return <form onSubmit={(event) => { event.preventDefault(); void saveName() }} className="flex w-full max-w-sm flex-col gap-2">
    <label htmlFor={inputId} className="sr-only">Display name</label>
    <input
      id={inputId}
      type="text"
      value={editState.draft}
      maxLength={PROFILE_NAME_MAX}
      disabled={saving}
      onChange={(event) => setDraft(event.target.value)}
      placeholder="Your name"
      className={inputClass}
    />
    {errorMessage ? <p role="alert" className="text-xs text-danger">{errorMessage}</p> : null}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" onClick={cancelEdit} disabled={saving} className={buttonSecondary}>Cancel</button>
      <button type="submit" disabled={saving} className={buttonPrimary}>{saving ? 'Saving…' : 'Save'}</button>
    </div>
  </form>
}

export function DeleteAccountControl({ profile }: { profile: UserProfileValue }) {
  const { deleteState, canConfirmDelete, requestDelete, setDeletePhrase, cancelDelete, confirmDelete } = profile
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const phraseId = useId()
  const open = deleteState.tag === 'confirming' || deleteState.tag === 'deleting' || deleteState.tag === 'error'
  const deleting = deleteState.tag === 'deleting'
  const phrase = deleteState.tag === 'confirming' || deleteState.tag === 'deleting' || deleteState.tag === 'error' ? deleteState.phrase : ''
  const error = deleteState.tag === 'error' ? deleteState.error : null

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return <>
    <button type="button" onClick={requestDelete} disabled={deleting} className={buttonDanger}>
      Delete account
    </button>
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={(event) => { if (event.target === event.currentTarget && !deleting) cancelDelete() }}
      onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); if (!deleting) cancelDelete() }}
      onClick={(event) => { if (event.target === dialogRef.current && !deleting) cancelDelete() }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[1.15rem] border border-default bg-raised p-6 text-foreground shadow-xl backdrop:bg-foreground/30"
    >
      <h2 id={titleId} className="font-display text-lg text-foreground">Delete your account permanently?</h2>
      <p className="mt-2 text-sm leading-6 text-muted">
        This removes your profile, notes, Spaces, sources, and generated study artifacts permanently. This action cannot be undone.
      </p>
      <form onSubmit={(event) => { event.preventDefault(); void confirmDelete() }} className="mt-5 grid gap-3">
        <div>
          <label htmlFor={phraseId} className={labelClass}>Type {ACCOUNT_DELETE_PHRASE} to confirm</label>
          <input
            id={phraseId}
            type="text"
            autoComplete="off"
            value={phrase}
            disabled={deleting}
            onChange={(event) => setDeletePhrase(event.target.value)}
            placeholder={ACCOUNT_DELETE_PHRASE}
            className={inputClass}
          />
        </div>
        {error ? <p role="alert" className="rounded-xl border border-danger bg-danger-surface px-3 py-2 text-sm text-danger">{apiErrorMessage(error)}</p> : null}
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={cancelDelete} disabled={deleting} className={buttonSecondary}>Cancel</button>
          <button type="submit" disabled={!canConfirmDelete || deleting} className={buttonDanger}>
            {deleting ? 'Deleting…' : 'Delete account forever'}
          </button>
        </div>
      </form>
    </dialog>
  </>
}
