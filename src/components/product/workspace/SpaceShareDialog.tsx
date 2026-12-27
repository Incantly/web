'use client'

import { useEffect, useState } from 'react'
import { AppIcon } from '../AppIcon'
import { UserAvatar } from './UserAvatar'
import { apiErrorMessage } from '../../../lib/api/errors'
import {
  listSpaceCollaborators,
  revokeSpaceGrant,
  shareSpace,
  updateSpaceGrantRole,
  type SpaceCollaboratorsResponse,
  type SpaceGrantRole,
} from '../../../lib/api/collabStudy'
import { buttonPrimary, buttonSecondary, iconButton, inputClass } from './ui'

interface SpaceShareDialogProps {
  open: boolean
  spaceId: string
  spaceName: string
  onClose: () => void
}

export function SpaceShareDialog({ open, spaceId, spaceName, onClose }: SpaceShareDialogProps) {
  const [data, setData] = useState<SpaceCollaboratorsResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<SpaceGrantRole>('EDITOR')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setError(null)
    listSpaceCollaborators(spaceId)
      .then((res) => {
        if (active) setData(res)
      })
      .catch((err) => {
        if (active) setError(apiErrorMessage(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, spaceId])

  if (!open) return null

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = email.trim()
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      await shareSpace(spaceId, { email: trimmed, role })
      setEmail('')
      const refreshed = await listSpaceCollaborators(spaceId)
      setData(refreshed)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const handleRoleChange = async (grantId: string, nextRole: SpaceGrantRole) => {
    setBusy(true)
    setError(null)
    try {
      await updateSpaceGrantRole(spaceId, grantId, nextRole)
      const refreshed = await listSpaceCollaborators(spaceId)
      setData(refreshed)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (grantId: string) => {
    setBusy(true)
    setError(null)
    try {
      await revokeSpaceGrant(spaceId, grantId)
      const refreshed = await listSpaceCollaborators(spaceId)
      setData(refreshed)
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="space-share-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-default bg-raised p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="space-share-title" className="truncate text-base font-semibold text-foreground">
              Share “{spaceName}”
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Collaborators get their own fresh quiz attempts &amp; independent flashcard schedules.
            </p>
          </div>
          <button type="button" onClick={onClose} className={iconButton} aria-label="Close share dialog">
            <AppIcon name="close" className="size-4" />
          </button>
        </div>

        {error ? (
          <div role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger-surface px-3 py-2 text-xs text-danger">
            {error}
          </div>
        ) : null}

        {data?.myRole === 'OWNER' || !data ? (
          <form onSubmit={(e) => void handleInvite(e)} className="mt-4 flex flex-col gap-2.5">
            <div className="flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Invite teammate by email…"
                required
                className={`${inputClass} min-w-0 flex-1`}
              />
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className={`${buttonPrimary} shrink-0 bg-[#2B62D9] text-white hover:bg-[#2453BA]`}
              >
                {busy ? 'Sharing…' : 'Share'}
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted">Role:</span>
              {(['EDITOR', 'VIEWER'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                    role === r
                      ? 'border-[#2B62D9] bg-[#2B62D9]/15 text-[#2B62D9] dark:text-[#7BA7FF]'
                      : 'border-default bg-surface text-muted hover:text-foreground'
                  }`}
                >
                  {r === 'EDITOR' ? 'Editor' : 'Viewer'}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-subtle">
                {role === 'EDITOR' ? 'Can curate cards & start group tests' : 'Can study & take quizzes'}
              </span>
            </div>
          </form>
        ) : null}

        <div className="mt-4 border-t border-default pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">
            People with access
          </p>
          {loading ? (
            <p className="mt-3 text-xs text-muted">Loading collaborators…</p>
          ) : data ? (
            <ul className="mt-2.5 divide-y divide-default/60">
              <li className="flex items-center gap-2.5 py-2">
                <UserAvatar seed={data.owner.id} name={data.owner.name} imageUrl={data.owner.avatarUrl} sizeClassName="size-7" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{data.owner.name}</p>
                </div>
                <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                  Owner
                </span>
              </li>
              {(data.grants ?? []).map((member) => (
                <li key={member.id} className="flex items-center gap-2.5 py-2">
                  <UserAvatar seed={member.user.id} name={member.user.name} imageUrl={member.user.avatarUrl} sizeClassName="size-7" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{member.user.name}</p>
                  </div>
                  {data.myRole === 'OWNER' ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label={`Role for ${member.user.name}`}
                        value={member.role}
                        disabled={busy}
                        onChange={(e) => void handleRoleChange(member.id, e.target.value as SpaceGrantRole)}
                        className="rounded-lg border border-default bg-surface px-2 py-1 text-xs text-foreground"
                      >
                        <option value="EDITOR">Editor</option>
                        <option value="VIEWER">Viewer</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevoke(member.id)}
                        className="rounded-lg px-2 py-1 text-xs text-danger hover:bg-danger-surface"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                      {member.role === 'EDITOR' ? 'Editor' : 'Viewer'}
                    </span>
                  )}
                </li>
              ))}
              {(data.grants ?? []).length === 0 ? (
                <li className="py-3 text-center text-xs text-subtle">
                  Only you have access to this Space right now.
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className={buttonSecondary}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
