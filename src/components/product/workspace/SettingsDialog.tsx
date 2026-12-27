'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useAssistant } from '@/hooks/use-assistant'
import { useBilling } from '@/hooks/use-billing'
import { useEntitlements } from '@/hooks/use-entitlements'
import { useNotifications } from '@/hooks/use-notifications'
import { useUserProfile } from '@/hooks/use-user-profile'
import { apiErrorMessage, isApiError } from '../../../lib/api/errors'
import { AppIcon, type IconName } from '../AppIcon'
import { useCurrentUser } from '../SessionGate'
import { SignOutButton } from '../SignOutButton'
import { DeleteAccountControl, ProfileNameControl } from './AccountSettingsControls'
import { BillingMessage, CancelPlanButton, ManageBillingButton, MarketingEmailToggle, PlanLink, RefundButton, ResumePlanButton, UsageValue } from './BillingControls'
import { formatAiAllowanceStatus } from './entitlementsModel'
import { CollaborationEmailToggle, NoteEmailToggle, ThreadEmailToggle } from './NotificationsSettings'
import { iconButton } from './ui'
import { requestWalkthrough } from './walkthroughModel'
import { useNavigation } from '@/hooks/use-navigation'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { TrashList } from './TrashViews'
import { readAutocompleteEnabled, writeAutocompleteEnabled } from '@/lib/document-editor/autocompletePref'
import { readSpellcheckEnabled, writeSpellcheckEnabled } from '@/lib/document-editor/spellcheckPref'
import { useWorkspaceThemePreference, type WorkspaceThemePreference } from '@/lib/workspaceTheme'

type Row = { id: string; label: string; description?: string; keywords?: string; control: ReactNode }
type Section = { id: string; label: string; icon: IconName; rows: Row[]; lead?: ReactNode }

/** The keyboard shortcuts the workspace actually handles. */
const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: 'Search' },
  { keys: ['⌘', 'J'], label: 'Open or close the chat' },
  { keys: ['⌘', '\\'], label: 'Collapse or expand the sidebar' },
  { keys: ['⌘', 'F'], label: 'Find in note' },
  { keys: ['⌘', ','], label: 'Open settings' },
]

function Keys({ keys }: { keys: string[] }) {
  return <span className="flex shrink-0 items-center gap-1">{keys.map((key) => <kbd key={key} className="grid min-w-7 place-items-center rounded-md border border-default bg-surface px-1.5 py-0.5 font-sans text-xs text-muted">{key}</kbd>)}</span>
}

function Value({ children }: { children: ReactNode }) {
  return <span className="min-w-0 break-words text-sm text-muted">{children}</span>
}

function resetTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

const APPEARANCE_OPTIONS: { value: WorkspaceThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

function ReplayWalkthroughControl() {
  const { closeSettings } = useWorkspaceUI()
  const { activeNoteId } = useNavigation()
  return (
    <button
      type="button"
      onClick={() => {
        closeSettings()
        // Let the settings dialog finish closing so the tour spotlights the page behind it.
        window.setTimeout(() => requestWalkthrough(), 450)
      }}
      className="min-h-11 rounded-lg border border-default bg-surface px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-raised"
    >
      {activeNoteId ? 'Replay note tour' : 'Replay walkthrough'}
    </button>
  )
}

function AppearanceControl() {
  const { preference, resolved, select } = useWorkspaceThemePreference()
  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      className="inline-flex shrink-0 items-center rounded-xl border border-default bg-surface p-0.5"
    >
      {APPEARANCE_OPTIONS.map((option) => {
        const active = preference === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => select(option.value)}
            title={option.value === 'system' ? `Follows your system (currently ${resolved})` : option.label}
            className={`min-h-8 rounded-[0.6rem] px-3 text-xs font-medium transition-colors ${
              active
                ? 'bg-raised text-foreground shadow-xs'
                : 'text-muted hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function SpellcheckToggle({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState<boolean>(() => readSpellcheckEnabled(userId))

  function toggle() {
    const next = !enabled
    setEnabled(next)
    writeSpellcheckEnabled(userId, next)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Spelling and grammar check"
      onClick={toggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 ${
        enabled ? 'bg-[#2B62D9]' : 'bg-default'
      }`}
    >
      <span
        aria-hidden="true"
        className={`block size-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function AutocompleteToggle({ userId }: { userId: string }) {
  const [enabled, setEnabled] = useState<boolean>(() => readAutocompleteEnabled(userId))

  function toggle() {
    const next = !enabled
    setEnabled(next)
    writeAutocompleteEnabled(userId, next)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Inline autocomplete"
      onClick={toggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 ${
        enabled ? 'bg-[#2B62D9]' : 'bg-default'
      }`}
    >
      <span
        aria-hidden="true"
        className={`block size-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function SharedSpaceMemoryToggle({ userId }: { userId: string }) {
  const storageKey = `incantly:space-memory-enabled:${userId}`
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })

  function toggle() {
    setEnabled((current) => {
      const next = !current
      try {
        localStorage.setItem(storageKey, String(next))
      } catch {
        /* ignore storage failures */
      }
      return next
    })
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Shared Space memory"
      onClick={toggle}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B62D9]/60 ${
        enabled ? 'bg-[#2B62D9]' : 'bg-default'
      }`}
    >
      <span
        aria-hidden="true"
        className={`block size-5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

function useSections(): Section[] {
  const user = useCurrentUser()
  const { allowance } = useAssistant()
  const billing = useBilling()
  const entitlements = useEntitlements()
  const notifications = useNotifications()
  const profile = useUserProfile()
  const resets = allowance.data ? resetTime(allowance.data.resetsAt) : null
  const allowanceValue = allowance.isPending ? 'Checking…'
    : allowance.data ? formatAiAllowanceStatus(allowance.data)
    : isApiError(allowance.error, 'AI_ALLOWANCE_UNAVAILABLE') ? 'Not available right now' : 'Couldn’t load'

  return [
    {
      id: 'general', label: 'General', icon: 'settings', rows: [
        {
          id: 'appearance',
          label: 'Appearance',
          description: 'Switch Notes between Light, Dark, or match your system appearance automatically.',
          keywords: 'theme dark mode light mode system appearance color',
          control: <AppearanceControl />,
        },
        {
          id: 'walkthrough',
          label: 'Walkthrough',
          description: 'Replay the guided tour of Incantly. Inside a note it replays the note editor tour instead.',
          keywords: 'tour onboarding help guide tutorial walkthrough replay',
          control: <ReplayWalkthroughControl />,
        },
        {
          id: 'space-memory',
          label: 'Shared Space memory',
          description: 'Allow the assistant to remember helpful preferences, goals, and key facts across notes within the same Space.',
          keywords: 'spaces memory ai context shared learning',
          control: <SharedSpaceMemoryToggle userId={user.id} />,
        },
        {
          id: 'inline-autocomplete',
          label: 'Inline autocomplete',
          description: 'Show ghost-text suggestions after a short pause while writing notes. Press Tab to accept or Esc to dismiss.',
          keywords: 'autocomplete ghost text tab completion writing ai',
          control: <AutocompleteToggle userId={user.id} />,
        },
        {
          id: 'spellcheck',
          label: 'Spelling & grammar check',
          description: 'Highlight spelling and grammar issues locally as you write notes. Click an underlined word to fix or add to your dictionary.',
          keywords: 'spelling grammar spellcheck typos underline dictionary writing',
          control: <SpellcheckToggle userId={user.id} />,
        },
        { id: 'editor', label: 'Note editor', description: 'Notes open in the Incantly document editor.', keywords: 'writing document', control: <Value>Incantly editor</Value> },
        ...SHORTCUTS.map((shortcut) => ({ id: `shortcut-${shortcut.label}`, label: shortcut.label, description: undefined, keywords: 'keyboard shortcut', control: <Keys keys={shortcut.keys} /> })),
      ],
    },
    {
      id: 'account', label: 'Account', icon: 'user', rows: [
        { id: 'name', label: 'Name', description: 'Shown on shared notes and collaboration threads.', keywords: 'profile rename display name', control: <ProfileNameControl profile={profile} /> },
        { id: 'email', label: 'Email', keywords: 'profile address', control: <Value>{user.email}</Value> },
        { id: 'emails', label: 'Product emails', description: 'News about Incantly and plan offers. Billing emails are always sent.', keywords: 'marketing newsletter unsubscribe', control: <MarketingEmailToggle /> },
        { id: 'sign-in', label: 'Sign-in', description: 'Connect Google for faster sign-in, or sign out of this device.', keywords: 'google sign out logout', control: <SignOutButton /> },
        { id: 'delete-account', label: 'Delete account', description: 'Permanently delete your account and all notes, sources, and artifacts.', keywords: 'danger remove account close', control: <DeleteAccountControl profile={profile} /> },
      ],
    },
    {
      id: 'billing', label: 'Plan & billing', icon: 'card', lead: <BillingMessage />, rows: [
        { id: 'plan', label: billing.planLabel, description: billing.planStatus, keywords: 'subscription upgrade pro max free pricing', control: <PlanLink /> },
        ...(billing.can.resume ? [{ id: 'resume', label: 'Keep your plan', description: 'Undo the cancellation so your plan keeps renewing.', keywords: 'subscription resume', control: <ResumePlanButton /> }] : []),
        ...(billing.can.manage ? [{ id: 'manage', label: 'Billing details', description: 'Invoices, receipts and your card, handled by Polar.', keywords: 'invoice receipt card payment polar portal', control: <ManageBillingButton /> }] : []),
        ...(billing.can.cancel ? [{ id: 'cancel', label: 'Cancel plan', description: 'Move to Free at the end of the period you paid for.', keywords: 'subscription downgrade', control: <CancelPlanButton /> }] : []),
        ...(billing.can.refund ? [{ id: 'refund', label: 'Refund', description: 'Within 5 days of a payment. Ends your paid plan straight away.', keywords: 'money back', control: <RefundButton /> }] : []),
      ],
    },
    {
      id: 'notifications', label: 'Notifications', icon: 'bell', rows: [
        { id: 'email-all', label: 'Collaboration emails', description: 'Mentions, replies and shares by email. Turning this off stops every collaboration email; the notification bell here is unaffected.', keywords: 'email mute unsubscribe mention', control: <CollaborationEmailToggle /> },
        ...(notifications.prefsLoading
          ? [{ id: 'scopes-loading', label: 'Muted notes and threads', keywords: 'email mute', control: <Value>Loading…</Value> }]
          : notifications.prefsError
            ? [{
              id: 'scopes-error', label: 'Muted notes and threads', description: apiErrorMessage(notifications.prefsError), keywords: 'email mute',
              control: <button type="button" onClick={notifications.retryPrefs} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-button hover:bg-surface">Try again</button>,
            }]
            : notifications.preferences && (notifications.preferences.notes.length > 0 || notifications.preferences.threads.length > 0)
              ? [
                ...notifications.preferences.notes.map((entry) => ({
                  id: `note-${entry.noteId}`,
                  label: notifications.noteTitle(entry.noteId) ?? 'Untitled note',
                  description: 'Email about this note.',
                  keywords: 'email mute note',
                  control: <NoteEmailToggle noteId={entry.noteId} />,
                })),
                ...notifications.preferences.threads.map((entry) => ({
                  id: `thread-${entry.threadId}`,
                  label: `Thread on ${entry.noteId ? (notifications.noteTitle(entry.noteId) ?? 'Untitled note') : 'a note'}`,
                  description: `Thread ${entry.threadId}`,
                  keywords: 'email mute thread comment',
                  control: <ThreadEmailToggle noteId={entry.noteId} threadId={entry.threadId} />,
                })),
              ]
              : [{ id: 'scopes-empty', label: 'Muted notes and threads', description: 'Nothing muted. Mute a note from its Note actions menu, or a thread from the comments panel.', keywords: 'email mute', control: <Value>None</Value> }]),
      ],
    },
    {
      id: 'trash', label: 'Trash', icon: 'trash', lead: <TrashList />, rows: [],
    },
    {
      id: 'usage', label: 'Usage', icon: 'sparkles', rows: [
        ...billing.usage.rows.map((row) => ({ id: `usage-${row.key}`, label: row.label, keywords: 'limit quota plan', control: <UsageValue value={row.value} reset={row.reset} state={row.state} /> })),
        ...(entitlements.loading
          ? [{ id: 'entitlements-loading', label: 'Collaboration usage', keywords: 'live minutes comments quota', control: <Value>Checking…</Value> }]
          : entitlements.error
            ? [{
              id: 'entitlements-error', label: 'Collaboration usage', description: apiErrorMessage(entitlements.error), keywords: 'live minutes comments quota',
              control: <button type="button" onClick={entitlements.retry} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-button hover:bg-surface">Try again</button>,
            }]
            : entitlements.rows.map((row) => ({
              id: `entitlement-${row.key}`,
              label: row.label,
              description: entitlements.planLabel ? `Current plan: ${entitlements.planLabel}` : undefined,
              keywords: 'collaboration live minutes comments limit quota',
              control: <UsageValue value={row.value} reset={row.reset} state={row.state} />,
            }))),
        ...(entitlements.upgradePlan ? [{ id: 'entitlement-upgrade', label: `Need more collaboration room?`, description: `Upgrade to ${entitlements.upgradePlan === 'MAX' ? 'Max' : 'Pro'} for higher limits.`, keywords: 'upgrade plan pro max', control: <PlanLink /> }] : []),
        { id: 'allowance', label: 'AI allowance', description: allowance.data?.limitedBy === 'global' ? 'Limited by overall service demand today.' : 'Daily assistant allowance remaining.', keywords: 'chat assistant limit quota', control: <Value>{allowanceValue}</Value> },
        { id: 'reset', label: 'Resets', description: 'Your allowance renews every day.', keywords: 'limit', control: <Value>{resets ?? '—'}</Value> },
      ],
    },
  ]
}

function SettingRow({ row }: { row: Row }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-default py-4 last:border-b-0">
    <div className="min-w-0 flex-1 basis-48">
      <p className="text-sm text-foreground">{row.label}</p>
      {row.description ? <p className="mt-0.5 text-sm leading-6 text-muted">{row.description}</p> : null}
    </div>
    <div className="flex min-w-0 max-w-full items-center">{row.control}</div>
  </div>
}

/**
 * Settings as a modal over the workspace: sections on the left (a row of tabs on small screens),
 * label-and-control rows on the right, and a search that filters rows across every section.
 */
export function SettingsDialog({ open, section = null, onClose }: { open: boolean; section?: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [active, setActive] = useState(section ?? 'general')
  // Opening on a named section (e.g. Trash) switches to it; reopening without one keeps the last.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open && section) setActive(section)
  }
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const sections = useSections()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    // Opening a modal focuses its first control (Close); start in Search instead.
    if (open && !dialog.open) { dialog.showModal(); search.current?.focus() }
    if (!open && dialog.open) dialog.close()
  }, [open])

  const term = query.trim().toLowerCase()
  const matches = term
    ? sections.map((section) => ({ ...section, rows: section.rows.filter((row) => `${section.label} ${row.label} ${row.description ?? ''} ${row.keywords ?? ''}`.toLowerCase().includes(term)) })).filter((section) => section.rows.length || (section.lead && section.label.toLowerCase().includes(term)))
    : sections.filter((section) => section.id === active)

  return <dialog ref={ref} aria-labelledby={titleId} onClose={(event) => { if (event.target === event.currentTarget) onClose() }} onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); onClose() }}
    onClick={(event) => { if (event.target === ref.current) onClose() }}
    className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden gloss-panel p-0 text-foreground open:flex open:flex-col sm:m-auto sm:h-[min(42rem,calc(100dvh-2rem))] sm:w-[min(60rem,calc(100vw-2rem))] sm:rounded-[1.15rem] sm:border">
    {open ? <>
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-default pl-5 pr-2 pt-[env(safe-area-inset-top)] sm:pt-0">
        <h2 id={titleId} className="font-display text-xl text-foreground">Settings</h2>
        <button type="button" onClick={onClose} className={iconButton} aria-label="Close settings"><AppIcon name="close" className="size-5" /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Settings sections" className="shrink-0 border-b border-default p-3 md:w-60 md:border-b-0 md:border-r">
          <label className="flex min-h-11 items-center gap-2 rounded-xl border border-default bg-surface px-3 transition-[border-color,box-shadow] focus-within:border-button focus-within:ring-4 focus-within:ring-button/15 motion-reduce:transition-none">
            <AppIcon name="search" className="size-4 shrink-0 text-muted" />
            <input ref={search} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search settings"
              className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle focus-visible:outline-none sm:text-sm" />
          </label>
          <p className="mb-1 mt-5 hidden px-3 text-xs text-muted md:block">Preferences</p>
          <ul className="mt-2 flex gap-1 overflow-x-auto md:mt-0 md:flex-col md:overflow-visible">
            {sections.map((section) => {
              const selected = !term && section.id === active
              return <li key={section.id} className="shrink-0">
                <button type="button" aria-current={selected ? 'page' : undefined} onClick={() => { setActive(section.id); setQuery('') }}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors ${selected ? 'bg-surface font-medium text-foreground' : 'text-muted hover:bg-surface hover:text-foreground'}`}>
                  <AppIcon name={section.icon} className="size-[1.125rem] shrink-0" />{section.label}
                </button>
              </li>
            })}
          </ul>
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 md:px-8">
          {matches.length ? matches.map((section) => <section key={section.id} aria-labelledby={`settings-${section.id}`} className="mb-8 last:mb-0">
            <h3 id={`settings-${section.id}`} className="font-display text-lg text-foreground">{section.label}</h3>
            {section.lead}
            <div className="mt-2">{section.rows.map((row) => <SettingRow key={row.id} row={row} />)}</div>
          </section>) : <p role="status" className="py-10 text-center text-sm text-muted">No settings match “{query.trim()}”.</p>}
        </div>
      </div>
    </> : null}
  </dialog>
}
