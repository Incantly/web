'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { AppIcon } from '../AppIcon'
import { useShareDialog as useShareDialogState, useSharing } from '@/hooks/use-sharing'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { apiErrorMessage } from '../../../lib/api/errors'
import type { GrantDto, GrantRole, InvitationDto, ShareLinkDto, ShareUserDto } from '../../../lib/api/sharing'
import { GRANT_ROLES } from './sharingModel'
import { ConfirmDialog, ErrorState, ListSkeleton, buttonSecondary } from './ui'

const ROLE_META: Record<GrantRole, { label: string; description: string }> = {
  EDITOR: { label: 'Can edit', description: 'User can read and edit the document' },
  COMMENTER: { label: 'Can comment', description: 'User can read and add comments' },
  VIEWER: { label: 'Can read', description: 'User can only read the document' },
}

function Avatar({ name }: { seed?: string; name: string }) {
  const initial = (name.trim()[0] ?? '?').toUpperCase()
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-inverse"
    >
      {initial}
    </span>
  )
}

function ChevronUpDown() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-3.5 shrink-0 opacity-60" aria-hidden="true">
      <path d="M5 6l3-3 3 3M5 10l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function RoleDropdown({
  value,
  onChange,
  disabled,
  label,
}: {
  value: GrantRole
  onChange: (role: GrantRole) => void
  disabled?: boolean
  label: string
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 items-center gap-2 rounded-lg bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-raised disabled:opacity-50"
      >
        <span>{ROLE_META[value].label}</span>
        <ChevronUpDown />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className="absolute right-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-default bg-canvas p-1.5 shadow-xl"
        >
          {GRANT_ROLES.map((role) => {
            const selected = role === value
            return (
              <button
                key={role}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setOpen(false)
                  if (role !== value) onChange(role)
                }}
                className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                  selected ? 'bg-surface' : 'hover:bg-surface/70'
                }`}
              >
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center text-foreground">
                  {selected ? <AppIcon name="check" className="size-3.5" /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{ROLE_META[role].label}</span>
                  <span className="mt-0.5 block text-xs leading-4 text-muted">{ROLE_META[role].description}</span>
                </span>
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function GeneralAccessDropdown({
  isPublic,
  disabled,
  busy,
  onSelectPublic,
}: {
  isPublic: boolean
  disabled?: boolean
  busy?: boolean
  onSelectPublic: (wantPublic: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-xl py-1.5 pr-2 text-left transition-colors hover:bg-surface/60 disabled:opacity-60"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-muted">
          <AppIcon name={isPublic ? 'globe' : 'unlink'} className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">
            {isPublic ? 'Anyone with a link' : 'Private'}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {isPublic ? 'Anyone on the internet can access' : 'Only invited people have access'}
          </span>
        </span>
        <ChevronUpDown />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="General access"
          className="absolute bottom-full left-0 z-50 mb-1.5 w-80 max-w-[calc(100vw-3rem)] rounded-xl border border-default bg-canvas p-1.5 shadow-xl"
        >
          <button
            type="button"
            role="option"
            aria-selected={!isPublic}
            onClick={() => { setOpen(false); if (isPublic) onSelectPublic(false) }}
            className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors ${
              !isPublic ? 'bg-surface' : 'hover:bg-surface/70'
            }`}
          >
            <span className="grid size-4 shrink-0 place-items-center text-foreground">
              {!isPublic ? <AppIcon name="check" className="size-3.5" /> : null}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-muted">
              <AppIcon name="unlink" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">Private</span>
              <span className="mt-0.5 block text-xs text-muted">Only invited people have access</span>
            </span>
          </button>
          <button
            type="button"
            role="option"
            aria-selected={isPublic}
            onClick={() => { setOpen(false); if (!isPublic) onSelectPublic(true) }}
            className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left transition-colors ${
              isPublic ? 'bg-surface' : 'hover:bg-surface/70'
            }`}
          >
            <span className="grid size-4 shrink-0 place-items-center text-foreground">
              {isPublic ? <AppIcon name="check" className="size-3.5" /> : null}
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-muted">
              <AppIcon name="globe" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-foreground">Anyone with a link</span>
              <span className="mt-0.5 block text-xs text-muted">Anyone on the internet can access</span>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  )
}

function OwnerRow({ owner, isCurrentUser }: { owner: ShareUserDto; isCurrentUser: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar seed={owner.id} name={owner.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{owner.name}</span>
        <span className="block truncate text-xs text-muted">{isCurrentUser ? 'You are owner' : 'Owner'}</span>
      </span>
    </li>
  )
}

const SPEND_SPLIT_PRESETS = [0, 50, 70, 75, 100] as const

function ShareSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-[#2B62D9]' : 'bg-default'
      }`}
    >
      <span
        aria-hidden="true"
        className={`block size-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function SpendSplitControl({
  pct,
  accepted,
  onChange,
  disabled,
}: {
  pct: number
  accepted?: boolean
  onChange: (pct: number) => void
  disabled?: boolean
}) {
  return (
    <div className="mt-2.5 border-t border-default pt-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted">AI daily spend split</span>
        <span className="font-medium tabular-nums text-foreground">
          {pct === 0 ? 'Collaborator pays 100%' : pct === 100 ? 'You cover 100%' : `You ${pct}% · Them ${100 - pct}%`}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2.5">
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={pct}
          disabled={disabled}
          aria-label="Host AI spend share percentage"
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-5 min-w-0 flex-1 cursor-pointer accent-[#2B62D9] disabled:opacity-50"
        />
      </div>
      <div className="mt-1.5 inline-flex w-full items-center gap-0.5 rounded-lg border border-default bg-surface p-0.5">
        {SPEND_SPLIT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={disabled}
            onClick={() => onChange(preset)}
            className={`flex-1 rounded-md py-1 text-[0.7rem] font-medium tabular-nums transition-colors ${
              pct === preset
                ? 'bg-[#2B62D9] text-white shadow-xs'
                : 'text-muted hover:text-foreground'
            }`}
          >
            {preset === 0 ? 'Own' : preset === 50 ? '50/50' : `${preset}%`}
          </button>
        ))}
      </div>
      {pct > 0 ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[0.7rem] text-muted">
          <span>
            {accepted === undefined
              ? 'Collaborator will be asked to agree; either side can pull out anytime.'
              : accepted
                ? 'Agreed by collaborator · either side can pull out anytime.'
                : 'Waiting for collaborator to agree (using own spend until accepted).'}
          </span>
          {accepted ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(0)}
              className="shrink-0 font-medium text-danger/85 hover:text-danger disabled:opacity-50"
            >
              Stop split
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function GrantRow({
  grant,
  canManage,
  changing,
  busy,
  onRole,
  onUpdateChat,
  onRevoke,
}: {
  grant: GrantDto
  canManage: boolean
  changing: boolean
  busy: boolean
  onRole: (role: GrantRole) => void
  onUpdateChat: (shareAiChat: boolean, aiChatHostSharePct: number) => void
  onRevoke: () => void
}) {
  const [chatOpen, setChatOpen] = useState(false)
  const shareAiChat = Boolean(grant.shareAiChat)
  const hostPct = grant.aiChatHostSharePct ?? 0
  const splitAccepted = Boolean(grant.aiChatSplitAccepted)

  return (
    <li className="py-2">
      <div className="flex items-center gap-3">
        <Avatar seed={grant.user.id} name={grant.user.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-foreground">{grant.user.name}</span>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
            {canManage ? (
              <>
                <button
                  type="button"
                  onClick={() => setChatOpen((v) => !v)}
                  disabled={busy || changing}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={`size-1.5 rounded-full ${shareAiChat ? 'bg-[#2B62D9]' : 'bg-default'}`}
                  />
                  <span>
                    {shareAiChat
                      ? hostPct > 0
                        ? `AI chat · ${hostPct}%${splitAccepted ? '' : ' (Pending)'}`
                        : 'AI chat · Own spend'
                      : 'AI chat: Private'}
                  </span>
                </button>
                <span aria-hidden="true" className="text-subtle">·</span>
                <button
                  type="button"
                  onClick={onRevoke}
                  disabled={busy || changing}
                  className="text-xs font-medium text-danger/85 transition-colors hover:text-danger disabled:opacity-50"
                  aria-label={busy ? `Removing ${grant.user.name}` : `Remove ${grant.user.name}`}
                >
                  {busy ? 'Removing…' : 'Remove'}
                </button>
              </>
            ) : (
              <span className="block truncate text-xs text-muted">
                {ROLE_META[grant.role].label}{shareAiChat ? ' · Shared AI chat' : ''}
              </span>
            )}
          </div>
        </span>
        {canManage ? (
          <RoleDropdown
            label={`Role for ${grant.user.name}`}
            value={grant.role}
            onChange={onRole}
            disabled={busy || changing}
          />
        ) : (
          <span className="shrink-0 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-muted">
            {ROLE_META[grant.role].label}
          </span>
        )}
      </div>
      {canManage && chatOpen ? (
        <div className="mt-2.5 ml-13 rounded-xl border border-default bg-raised px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">Share AI chat</span>
            <ShareSwitch
              checked={shareAiChat}
              disabled={busy || changing}
              label={`Share AI chat with ${grant.user.name}`}
              onChange={(next) => onUpdateChat(next, next ? (hostPct || 50) : 0)}
            />
          </div>
          {shareAiChat ? (
            <SpendSplitControl
              pct={hostPct}
              accepted={splitAccepted}
              disabled={busy || changing}
              onChange={(nextPct) => onUpdateChat(true, nextPct)}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

function InvitationRow({
  invitation,
  canManage,
  busy,
  onRevoke,
}: {
  invitation: InvitationDto
  canManage: boolean
  busy: boolean
  onRevoke: () => void
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-muted">
        <AppIcon name="inbox" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{invitation.email ?? 'Invited'}</span>
        {canManage ? (
          <button
            type="button"
            onClick={onRevoke}
            disabled={busy}
            className="text-xs font-medium text-danger/85 transition-colors hover:text-danger disabled:opacity-50"
          >
            {busy ? 'Revoking…' : 'Revoke'}
          </button>
        ) : (
          <span className="block truncate text-xs text-muted">Pending invite</span>
        )}
      </span>
      <span className="shrink-0 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-muted">
        {ROLE_META[invitation.role].label}
      </span>
    </li>
  )
}

type Confirming =
  | { kind: 'grant'; grant: GrantDto }
  | { kind: 'invitation'; invitation: InvitationDto }
  | { kind: 'link'; link: ShareLinkDto }
  | null

function ShareDialogContent({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const dialog = useShareDialogState(noteId)
  const { openPlans } = useWorkspaceUI()
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [headerCopied, setHeaderCopied] = useState(false)
  const emailErrorId = useId()
  const inviteFailedId = useId()
  const collaborators = dialog.collaborators
  const grants = collaborators?.grants ?? []
  const invitations = collaborators?.invitations ?? []
  const activeLink = dialog.links[0] ?? null

  async function invite(event: FormEvent) {
    event.preventDefault()
    await dialog.submitInvite()
  }

  async function handleCopyHeaderLink() {
    if (activeLink) {
      await dialog.copyLink(activeLink)
      setHeaderCopied(true)
      setTimeout(() => setHeaderCopied(false), 1800)
      return
    }
    if (dialog.canManage) {
      await dialog.createLink()
      setHeaderCopied(true)
      setTimeout(() => setHeaderCopied(false), 1800)
    } else {
      await navigator.clipboard?.writeText(window.location.href).catch(() => {})
      setHeaderCopied(true)
      setTimeout(() => setHeaderCopied(false), 1800)
    }
  }

  async function handleGeneralAccessChange(wantPublic: boolean) {
    if (wantPublic) {
      if (!activeLink) await dialog.createLink()
    } else if (activeLink) {
      await dialog.revokeLink(activeLink.id)
    }
  }

  const confirmCopy = confirming?.kind === 'grant'
    ? { title: `Remove ${confirming.grant.user.name || 'this person'}?`, body: 'They lose access to this note immediately. You can invite them again later.', confirmLabel: 'Remove access' }
    : confirming?.kind === 'invitation'
      ? { title: 'Revoke this invitation?', body: `The invite${confirming.invitation.email ? ` for ${confirming.invitation.email}` : ''} stops working.`, confirmLabel: 'Revoke invitation' }
      : confirming ? { title: 'Revoke this link?', body: 'Anyone with this link loses access immediately.', confirmLabel: 'Revoke link' } : null

  async function confirm() {
    if (!confirming) return
    if (confirming.kind === 'grant') await dialog.revokeGrant(confirming.grant.id)
    else if (confirming.kind === 'invitation') await dialog.revokeInvitation(confirming.invitation.id)
    else await dialog.revokeLink(confirming.link.id)
  }

  return (
    <>
      {/* Header matching reference: Title left, Copy link + Close right */}
      <div className="flex items-center justify-between border-b border-default px-5 py-4">
        <h2 className="text-base font-semibold text-foreground">Share document</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyHeaderLink()}
            disabled={!dialog.online || dialog.creatingLink}
            className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
          >
            <AppIcon name={headerCopied ? 'check' : 'link'} className="size-4" />
            <span>{headerCopied ? 'Copied' : 'Copy link'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            <AppIcon name="close" className="size-4" />
          </button>
        </div>
      </div>

      <div className="px-5 py-4">
        {dialog.online ? null : (
          <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-surface px-3.5 py-2.5 text-xs text-muted">
            <AppIcon name="alert" className="size-4 shrink-0" />You’re offline. Sharing needs a connection.
          </p>
        )}

        {/* Invite bar: Email input + solid Invite button */}
        {dialog.canManage ? (
          <form onSubmit={invite} className="mb-4 space-y-2" noValidate>
            <div className="flex items-center gap-2">
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={dialog.email}
                maxLength={254}
                onChange={(event) => dialog.setEmail(event.target.value)}
                placeholder="Email address"
                aria-label="Email address"
                aria-invalid={Boolean(dialog.inviteError) || undefined}
                aria-describedby={dialog.inviteError ? emailErrorId : undefined}
                className="h-10 min-w-0 flex-1 rounded-xl border border-transparent bg-surface px-3.5 text-sm text-foreground placeholder:text-subtle outline-none transition-colors focus:border-default focus:bg-canvas"
              />
              <RoleDropdown
                label="Default role for invite"
                value={dialog.role}
                onChange={dialog.setRole}
                disabled={dialog.inviting}
              />
              <button
                type="submit"
                disabled={dialog.inviting || !dialog.online}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-4 text-sm font-semibold text-canvas transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <span aria-hidden="true" className="text-base leading-none">+</span>
                <span>{dialog.inviting ? 'Inviting…' : 'Invite'}</span>
              </button>
            </div>
            <div className="rounded-xl border border-default bg-raised px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-xs font-medium text-foreground">Share AI chat</span>
                  <span className="block text-[0.7rem] text-muted">
                    {dialog.shareAiChat ? 'Collaborator joins this note’s shared AI thread' : 'Note only — they use their own private chat'}
                  </span>
                </div>
                <ShareSwitch
                  checked={dialog.shareAiChat}
                  disabled={dialog.inviting}
                  label="Also share AI chat on this note"
                  onChange={dialog.setShareAiChat}
                />
              </div>
              {dialog.shareAiChat ? (
                <SpendSplitControl
                  pct={dialog.aiChatHostSharePct}
                  disabled={dialog.inviting}
                  onChange={dialog.setAiChatHostSharePct}
                />
              ) : null}
            </div>
            {dialog.inviteError ? <p id={emailErrorId} role="alert" className="text-xs text-danger">{dialog.inviteError}</p> : null}
            {dialog.inviteFailed ? (
              <div role="alert" className="rounded-xl border border-danger bg-danger-surface px-3.5 py-2.5 text-xs text-danger">
                <p id={inviteFailedId}>{apiErrorMessage(dialog.inviteFailed)}</p>
                {dialog.inviteLimitReached ? (
                  <button type="button" onClick={openPlans} className={`${buttonSecondary} mt-2`} aria-describedby={inviteFailedId}>
                    View plans
                  </button>
                ) : null}
              </div>
            ) : null}
            {dialog.inviteNotice ? (
              <p role="status" className="flex items-center gap-1.5 text-xs text-muted">
                <AppIcon name="checkCircle" className="size-3.5 shrink-0" />{dialog.inviteNotice}
              </p>
            ) : null}
          </form>
        ) : null}

        {/* Collaborators list */}
        <div>
          {dialog.status.loading ? (
            <ListSkeleton rows={2} label="Loading collaborators" />
          ) : dialog.status.error ? (
            <ErrorState message={apiErrorMessage(dialog.status.error)} onRetry={dialog.status.retry} />
          ) : collaborators ? (
            <ul className="space-y-0.5">
              <OwnerRow owner={collaborators.owner} isCurrentUser={dialog.canManage} />
              {grants.map((grant) => (
                <GrantRow
                  key={grant.id}
                  grant={grant}
                  canManage={dialog.canManage}
                  changing={dialog.changingId === grant.id}
                  busy={dialog.busyId === grant.id}
                  onRole={(role) => void dialog.changeRole(grant.id, role)}
                  onUpdateChat={(shareAiChat, pct) => void dialog.changeRole(grant.id, grant.role, { shareAiChat, aiChatHostSharePct: pct })}
                  onRevoke={() => setConfirming({ kind: 'grant', grant })}
                />
              ))}
              {invitations.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  invitation={invitation}
                  canManage={dialog.canManage}
                  busy={dialog.busyId === invitation.id}
                  onRevoke={() => setConfirming({ kind: 'invitation', invitation })}
                />
              ))}
            </ul>
          ) : null}

          {dialog.actionError ? (
            <div role="alert" className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-danger bg-danger-surface px-3.5 py-2 text-xs text-danger">
              <span>{apiErrorMessage(dialog.actionError)}</span>
              <button type="button" onClick={dialog.clearActionError} className="font-semibold hover:underline">Dismiss</button>
            </div>
          ) : null}
        </div>
      </div>

      {/* General access footer */}
      {dialog.canManage ? (
        <div className="border-t border-default px-5 py-4">
          <p className="mb-2 text-xs font-medium text-muted">General access</p>
          <div className="flex items-center justify-between gap-3">
            <GeneralAccessDropdown
              isPublic={Boolean(activeLink)}
              disabled={!dialog.online}
              busy={dialog.creatingLink || dialog.busyId === activeLink?.id}
              onSelectPublic={(wantPublic) => void handleGeneralAccessChange(wantPublic)}
            />
            {activeLink ? (
              <span className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-surface px-3 text-sm font-medium text-foreground">
                Can read
              </span>
            ) : null}
          </div>
          {dialog.linkError ? (
            <p role="alert" className="mt-2 text-xs text-danger">
              {typeof dialog.linkError === 'string' ? dialog.linkError : apiErrorMessage(dialog.linkError)}
            </p>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        destructive
        title={confirmCopy?.title ?? ''}
        body={confirmCopy?.body ?? ''}
        confirmLabel={confirmCopy?.confirmLabel ?? ''}
        onConfirm={() => void confirm()}
      />
    </>
  )
}

/** The note share dialog, modeled on a clean Liveblocks-style card. Mounted once in `WorkspaceDialogs`. */
export function ShareDialog() {
  const { shareDialogNoteId, closeShareDialog } = useSharing()

  useEffect(() => {
    if (!shareDialogNoteId) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeShareDialog() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shareDialogNoteId, closeShareDialog])

  if (!shareDialogNoteId) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share document"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) closeShareDialog() }}
    >
      <div className="w-full max-w-[33rem] rounded-2xl border border-default bg-canvas shadow-2xl">
        <ShareDialogContent key={shareDialogNoteId} noteId={shareDialogNoteId} onClose={closeShareDialog} />
      </div>
    </div>
  )
}
