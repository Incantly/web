'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { stageLabel } from './sourceStatus'
import { AppIcon, type IconName } from '../AppIcon'
import type { SourceStatus } from './model'

export const buttonPrimary = 'gloss-btn gloss-btn--fill inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-button px-4 text-sm font-semibold text-inverse hover:bg-button-hover disabled:cursor-not-allowed disabled:opacity-60'
export const buttonSecondary = 'gloss-btn gloss-btn--light inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-60'
export const buttonQuiet = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60'
export const buttonDanger = 'gloss-btn gloss-btn--fill inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-danger px-4 text-sm font-semibold text-inverse disabled:cursor-not-allowed disabled:opacity-60'
export const iconButton = 'grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground'
// Text fields swap the global focus outline for a softer ring that follows their rounded corners.
export const inputClass = 'mt-1.5 min-h-11 w-full rounded-xl border border-default bg-surface px-3.5 text-base text-foreground transition-[border-color,box-shadow] placeholder:text-subtle focus-visible:border-button focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-button/15 motion-reduce:transition-none'
export const labelClass = 'block text-sm font-semibold text-foreground'

export function PageFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={`mx-auto w-full ${wide ? 'max-w-[76rem]' : 'max-w-[64rem]'} px-4 py-6 sm:px-8 lg:px-12 lg:py-10`}>{children}</div>
}

/**
 * A page title. With an `icon`, the icon is a square exactly as tall as the eyebrow and title beside
 * it: both are sized from `--heading-title`, so they match at every width, and a subtitle sits under
 * the text without stretching the icon.
 */
export function PageHeading({ eyebrow, title, subtitle, actions, icon }: { eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 [--heading-title:clamp(2rem,4.5vw,3.25rem)] [--heading-icon:calc(1.25rem+var(--heading-title)*1.05)]">
    <div className={`grid min-w-0 items-start gap-x-4 ${icon ? 'grid-cols-[auto_minmax(0,1fr)]' : ''}`}>
      {icon}
      <div className="min-w-0">
        {/* Eyebrow line (1rem) + gap (0.25rem) + one title line (1.05 × title size) = --heading-icon. */}
        {eyebrow ? <p className="text-xs font-semibold uppercase leading-4 tracking-[0.12em] text-muted">{eyebrow}</p> : null}
        <h1 className={`${eyebrow ? 'mt-1' : ''} break-words font-display text-[length:var(--heading-title)] font-normal leading-[1.05] tracking-[-0.045em] text-foreground`}>{title}</h1>
      </div>
      {subtitle ? <p className={`${icon ? 'col-start-2' : ''} mt-2.5 max-w-[42rem] break-words text-sm leading-6 text-muted`}>{subtitle}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
}

/**
 * Sizes for a Space's icon, so it lines up with whatever sits beside it:
 * - `inline` (18px, no tile): rows of line icons, e.g. the sidebar, where every icon is 18px;
 * - `sm` (24px): breadcrumbs and pickers; `tile` (28px): ⌘K rows, like their other result tiles;
 * - `md` (36px): list rows; `lg` (56px): large standalone use;
 * - `heading`: a page heading's icon, as tall as its eyebrow and title (`--heading-icon`, set by `PageHeading`).
 */
const glyphSizes = {
  inline: { box: 'size-[1.125rem]', emoji: 'text-[0.95rem]', icon: 'size-[1.125rem]' },
  sm: { box: 'size-6 rounded-md bg-surface', emoji: 'text-sm', icon: 'size-4' },
  tile: { box: 'size-7 rounded-md bg-surface', emoji: 'text-base', icon: 'size-4' },
  md: { box: 'size-9 rounded-lg bg-surface', emoji: 'text-lg', icon: 'size-4' },
  lg: { box: 'size-14 rounded-2xl bg-surface', emoji: 'text-[1.75rem]', icon: 'size-6' },
  heading: { box: 'size-[var(--heading-icon)] rounded-2xl bg-surface', emoji: 'text-[calc(var(--heading-icon)*0.5)]', icon: 'size-[calc(var(--heading-icon)*0.4)]' },
} as const

/** A Space's icon: its emoji when set, otherwise the Space glyph, centred in a box of a fixed size. */
export function SpaceGlyph({ icon, size = 'md' }: { icon: string | null; size?: keyof typeof glyphSizes }) {
  const style = glyphSizes[size]
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center text-muted ${style.box}`}>
    {/* The emoji font draws emoji on their own metrics, the same on every system, so they sit centred. */}
    {icon ? <span className={`font-emoji leading-none ${style.emoji}`}>{icon}</span> : <AppIcon name="space" className={style.icon} />}
  </span>
}

export function ViewModeToggle({
  value,
  onChange,
  label = 'Layout',
}: {
  value: 'list' | 'grid'
  onChange: (next: 'list' | 'grid') => void
  label?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex min-h-11 items-center rounded-[0.625rem] border border-default bg-surface p-1"
    >
      <button
        type="button"
        aria-pressed={value === 'list'}
        aria-label="List view"
        title="List view"
        onClick={() => onChange('list')}
        className={`grid size-9 place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
          value === 'list' ? 'bg-raised text-foreground shadow-2xs' : 'text-muted hover:text-foreground'
        }`}
      >
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
        </svg>
      </button>
      <button
        type="button"
        aria-pressed={value === 'grid'}
        aria-label="Grid view"
        title="Grid view"
        onClick={() => onChange('grid')}
        className={`grid size-9 place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
          value === 'grid' ? 'bg-raised text-foreground shadow-2xs' : 'text-muted hover:text-foreground'
        }`}
      >
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="3.5" width="5" height="5" rx="1" />
          <rect x="11.5" y="3.5" width="5" height="5" rx="1" />
          <rect x="3.5" y="11.5" width="5" height="5" rx="1" />
          <rect x="11.5" y="11.5" width="5" height="5" rx="1" />
        </svg>
      </button>
    </div>
  )
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center rounded-[1.15rem] border border-dashed border-default px-6 py-12 text-center">
    <span className="grid size-12 place-items-center rounded-full bg-surface text-muted"><AppIcon name={icon} className="size-5" /></span>
    <p className="mt-4 text-base font-medium text-foreground">{title}</p>
    {body ? <p className="mt-1.5 max-w-[22rem] text-sm leading-6 text-muted">{body}</p> : null}
    {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
  </div>
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-col items-center rounded-[1.15rem] border border-danger bg-danger-surface px-6 py-10 text-center text-danger">
    <AppIcon name="alert" className="size-6" />
    <p className="mt-3 max-w-[24rem] text-sm leading-6">{message}</p>
    {onRetry ? <button type="button" onClick={onRetry} className={`${buttonSecondary} mt-4`}>Try again</button> : null}
  </div>
}

export function ListSkeleton({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return <div role="status" aria-label={label} className="divide-y divide-default border-y border-default">
    {Array.from({ length: rows }, (_, index) => <div key={index} className="flex items-center gap-4 py-4">
      <span className="size-9 shrink-0 animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />
      <span className="flex-1 space-y-2"><span className="block h-3.5 w-2/5 animate-pulse rounded bg-surface motion-reduce:animate-none" /><span className="block h-3 w-3/5 animate-pulse rounded bg-surface motion-reduce:animate-none" /></span>
    </div>)}
  </div>
}

/**
 * The content box's top bar (and the offline notice above it), pinned while the content scrolls.
 * One sticky wrapper holds both so they never overlap.
 */
export function TopBar({ banner, children }: { banner?: ReactNode; children: ReactNode }) {
  return <div className="sticky top-0 z-20 bg-raised">
    {banner}
    <div className="flex min-h-12 items-center gap-1.5 px-2 pt-1 sm:px-4">{children}</div>
  </div>
}

/** Offline notice, and a brief "back online" confirmation after reconnecting. */
export function OfflineBanner({ reconnected = false }: { reconnected?: boolean }) {
  return <div role="status" aria-live="polite" className="flex items-center gap-2 border-b border-default bg-surface px-4 py-2 text-xs text-muted sm:px-5">
    <AppIcon name={reconnected ? 'checkCircle' : 'alert'} className="size-4 shrink-0" />{reconnected ? 'Back online. Syncing your changes…' : 'You’re offline. Changes are saved on this device and sync when you reconnect.'}
  </div>
}

const statusStyles: Record<SourceStatus, { label: string; className: string; icon: IconName }> = {
  PENDING: { label: 'Waiting', className: 'bg-surface text-muted', icon: 'clock' },
  PROCESSING: { label: 'Processing', className: 'bg-surface text-muted', icon: 'clock' },
  READY: { label: 'Ready', className: 'bg-[#2B62D9] text-white', icon: 'check' },
  PARTIALLY_READY: { label: 'Partly ready', className: 'bg-[#F59E0B]/15 text-[#D97706]', icon: 'checkCircle' },
  FAILED: { label: 'Failed', className: 'bg-danger-surface text-danger', icon: 'alert' },
  QUARANTINED: { label: 'Blocked', className: 'bg-danger-surface text-danger', icon: 'close' },
  ARCHIVED: { label: 'Archived', className: 'bg-surface text-subtle', icon: 'archive' },
  DELETED: { label: 'Deleted', className: 'bg-surface text-subtle', icon: 'trash' },
}

/** Marks a note row as shared: the backend reports a live-room collaboration on it. */
export function SharedBadge() {
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs text-muted"><AppIcon name="share" className="size-3.5" />Shared</span>
}

/**
 * Compact icon-only source status indicator with distinct icon/color per stage and hover tooltip:
 * - READY: Incantly-blue circle with checkmark (matching the sidebar header status icon).
 * - PROCESSING: animated blue spinner ring.
 * - PARTIALLY_READY: warm amber partial-check badge.
 * - PENDING / FAILED / QUARANTINED / ARCHIVED / DELETED / AWAITING_PROCESSOR: distinct stage icons.
 */
export function StatusChip({ status, stage }: { status: SourceStatus; stage?: string | null }) {
  const style = statusStyles[status] ?? statusStyles.PENDING
  const awaiting = stage === 'AWAITING_PROCESSOR'
  const processing = !awaiting && status === 'PROCESSING'
  const label = awaiting ? 'Not searchable' : processing ? stageLabel(stage) ?? style.label : style.label
  const circleClass = awaiting ? 'bg-surface text-subtle' : style.className

  return (
    <span className="group/st relative inline-flex shrink-0 items-center" title={label} aria-label={label}>
      <span
        aria-hidden="true"
        className={`grid size-7 shrink-0 place-items-center rounded-full transition-colors duration-200 ${circleClass}`}
      >
        {processing ? (
          <span className="size-3.5 animate-spin rounded-full border-2 border-default border-t-[#2B62D9] motion-reduce:animate-none" />
        ) : awaiting ? (
          <AppIcon name="minus" className="size-3.5" strokeWidth={2.2} />
        ) : status === 'READY' ? (
          <AppIcon name="check" className="size-3.5" strokeWidth={2.5} />
        ) : (
          <AppIcon name={style.icon} className="size-3.5" strokeWidth={2} />
        )}
      </span>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-30 mt-1.5 w-max rounded-lg border border-default bg-raised px-2 py-1 text-xs font-medium text-foreground opacity-0 shadow-md transition-opacity duration-150 group-hover/st:opacity-100"
      >
        {label}
      </span>
    </span>
  )
}

/**
 * Accessible modal built on the native `<dialog>`: focus trap, Escape and background inertness
 * come from the browser. `variant="drawer"` docks it to the right edge as a full-height panel.
 */
export function Dialog({ open, onClose, title, description, headerAction, children, footer, variant = 'modal', bare = false }: { open: boolean; onClose: () => void; title: string; description?: string; headerAction?: ReactNode; children: ReactNode; footer?: ReactNode; variant?: 'modal' | 'drawer'; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const isDrawer = variant === 'drawer'
  const shape = isDrawer
    ? 'ml-auto mr-0 h-dvh max-h-none max-w-none w-[min(30rem,100vw)] rounded-none sm:rounded-l-[1.15rem]'
    : 'm-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-2rem))] rounded-[1.15rem]'

  return <dialog ref={ref} aria-labelledby={titleId} onClose={(event) => { if (event.target === event.currentTarget) onClose() }} onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); onClose() }}
    onClick={(event) => { if (event.target === ref.current) onClose() }}
    className={`${shape} gloss-panel p-0 text-left text-foreground open:flex open:flex-col open:gloss-pop`}>
    {bare ? <><h2 id={titleId} className="sr-only">{title}</h2>{children}</> : <>
    <header className={`flex items-start justify-between gap-3 px-5 pt-[max(1.1rem,env(safe-area-inset-top))] ${isDrawer ? 'pb-2' : 'border-b border-default pb-4'}`}>
      <div className="min-w-0">
        <h2 id={titleId} className="break-words font-display text-2xl leading-tight text-foreground">{title}</h2>
        {description ? <p className="mt-1 text-sm leading-6 text-muted">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {headerAction}
        <button type="button" onClick={onClose} className={iconButton} aria-label="Close"><AppIcon name="close" className="size-5" /></button>
      </div>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
    {footer ? <footer className={`flex flex-wrap justify-end gap-2 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] ${isDrawer ? 'pt-2' : 'border-t border-default pt-4'}`}>{footer}</footer> : null}
    </>}
  </dialog>
}

export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel, destructive = false }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; body: string; confirmLabel: string; destructive?: boolean }) {
  return <Dialog open={open} onClose={onClose} title={title}
    footer={<><button type="button" onClick={onClose} className={buttonSecondary}>Cancel</button><button type="button" onClick={() => { onConfirm(); onClose() }} className={destructive ? buttonDanger : buttonPrimary}>{confirmLabel}</button></>}>
    <p className="text-sm leading-6 text-muted">{body}</p>
  </Dialog>
}

/** Grid of file-card skeletons matching `GlassFile` tiles on the Notes Home page. */
export function NotesGridSkeleton({ count = 4, label = 'Loading' }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="gf-tile pointer-events-none select-none">
          <div className="flex min-h-11 items-center gap-2.5 px-3 pt-1.5">
            <span className="size-6 shrink-0 animate-pulse rounded-md bg-foreground/[0.08] motion-reduce:animate-none" />
            <span className="h-3.5 w-2/3 animate-pulse rounded-md bg-foreground/[0.08] motion-reduce:animate-none" />
          </div>
          <div className="gf-tile-page">
            <div className="space-y-2 px-4 pt-3.5">
              <span className="block h-3 w-3/4 animate-pulse rounded bg-foreground/[0.08] motion-reduce:animate-none" />
              <span className="block h-2 w-full animate-pulse rounded bg-foreground/[0.06] motion-reduce:animate-none" />
              <span className="block h-2 w-5/6 animate-pulse rounded bg-foreground/[0.06] motion-reduce:animate-none" />
              <span className="block h-2 w-2/3 animate-pulse rounded bg-foreground/[0.06] motion-reduce:animate-none" />
            </div>
          </div>
          <div className="flex min-h-8 items-center px-3 pb-1">
            <span className="h-2.5 w-1/2 animate-pulse rounded bg-foreground/[0.06] motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Underline tabs with arrow-key navigation. The caller renders the active panel. */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void; label: string }) {
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})
  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = tabs.findIndex((tab) => tab.id === value)
    const next = tabs[(index + step + tabs.length) % tabs.length].id
    onChange(next)
    refs.current[next]?.focus()
  }
  return <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {tabs.map((tab) => {
      const selected = tab.id === value
      return <button key={tab.id} ref={(node) => { refs.current[tab.id] = node }} type="button" role="tab" aria-selected={selected} tabIndex={selected ? 0 : -1} onClick={() => onChange(tab.id)} onKeyDown={onKey}
        className={`flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm transition-colors ${selected ? 'border-foreground font-medium text-foreground' : 'border-transparent text-muted hover:text-foreground'}`}>
        {tab.label}{tab.count !== undefined ? <span className="text-xs text-subtle">{tab.count}</span> : null}
      </button>
    })}
  </div>
}

/**
 * A primary button with a small arrow half on its right end that opens more ways to do the same
 * thing (e.g. "New note" ▾ "Add existing note"). The menu is the glossy panel used everywhere.
 */
export function SplitButton({ label, icon, onClick, menuLabel, items }: { label: string; icon?: IconName; onClick: () => void; menuLabel: string; items: { label: string; icon?: IconName; onSelect: () => void; disabled?: boolean }[] }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const onPointer = (event: PointerEvent) => { if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false }
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape' && ref.current?.open) { ref.current.open = false; ref.current.querySelector('summary')?.focus() } }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [])
  const half = 'gloss-btn gloss-btn--fill inline-flex min-h-11 items-center justify-center bg-button text-sm font-semibold text-inverse hover:bg-button-hover'
  return <div className="relative inline-flex">
    <button type="button" onClick={onClick} className={`${half} gap-2 rounded-l-xl rounded-r-none pl-4 pr-3.5`}>{icon ? <AppIcon name={icon} className="size-4" /> : null}{label}</button>
    <details ref={ref} className="group">
      <summary aria-label={menuLabel} className={`${half} w-10 cursor-pointer list-none rounded-l-none rounded-r-xl border-l border-inverse/25 [&::-webkit-details-marker]:hidden`}>
        <AppIcon name="chevron" className="size-4 rotate-90 transition-transform group-open:-rotate-90" />
      </summary>
      <ul className="gloss-panel gloss-pop absolute right-0 top-full z-30 mt-1.5 w-56 max-w-[calc(100vw-1rem)] rounded-2xl p-1.5">
        {items.map((item) => <li key={item.label}>
          <button type="button" disabled={item.disabled} onClick={() => { if (ref.current) ref.current.open = false; item.onSelect() }}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-sm text-foreground transition-colors hover:bg-foreground/[0.07] disabled:cursor-not-allowed disabled:opacity-50">
            {item.icon ? <AppIcon name={item.icon} className="size-4 shrink-0" /> : null}<span className="min-w-0 flex-1 truncate">{item.label}</span>
          </button>
        </li>)}
      </ul>
    </details>
  </div>
}

/** A simple dropdown menu of actions anchored to a trigger. */
/** One row of an `ActionMenu`. A `section` starts a headed group; `checked` marks the current choice of a group. */
export type ActionMenuItem = { label: string; icon?: IconName; glyph?: ReactNode; onSelect: () => void; destructive?: boolean; disabled?: boolean; hint?: string; section?: string; checked?: boolean }

export function ActionMenu({ label, items, align = 'right', trigger, triggerClassName }: {
  label: string
  items: ActionMenuItem[]
  align?: 'left' | 'right'
  /** What the button shows; the ··· icon by default. */
  trigger?: ReactNode
  triggerClassName?: string
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  // Prefer the requested side, then nudge the open menu so it stays 8px inside the screen.
  const [shift, setShift] = useState(0)
  function onToggle() {
    if (!ref.current?.open) { setShift(0); return }
    // `toggle` fires after the open menu is laid out, so it can be measured directly.
    const menu = ref.current.querySelector('ul')?.getBoundingClientRect()
    if (!menu) return
    const overRight = menu.right - (window.innerWidth - 8)
    const overLeft = 8 - menu.left
    setShift(overRight > 0 ? -overRight : overLeft > 0 ? overLeft : 0)
  }
  useEffect(() => {
    const onPointer = (event: PointerEvent) => { if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false }
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape' && ref.current?.open) { ref.current.open = false; ref.current.querySelector('summary')?.focus() } }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [])
  return <details ref={ref} onToggle={onToggle} className="group relative">
    <summary aria-label={label} title={label} className={`${triggerClassName ?? iconButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{trigger ?? <AppIcon name="more" className="size-5" />}</summary>
    <ul style={shift ? { translate: `${shift}px 0` } : undefined} className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full z-30 mt-1 max-h-[min(70svh,36rem)] w-56 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-2xl gloss-panel gloss-pop p-1.5`}>
      {items.map((item, at) => <li key={`${at}:${item.label}`}>
        {item.section ? <p className={`px-3 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-subtle ${at > 0 ? 'mt-1.5 border-t border-default pt-2.5' : 'pt-1.5'}`}>{item.section}</p> : null}
        <button type="button" disabled={item.disabled} aria-current={item.checked ? 'true' : undefined} onClick={() => { if (ref.current) ref.current.open = false; item.onSelect() }}
          className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-sm transition-colors hover:bg-foreground/[0.07] disabled:cursor-not-allowed disabled:opacity-50 ${item.destructive ? 'text-danger' : 'text-foreground'}`}>
          {item.glyph ?? (item.icon ? <AppIcon name={item.icon} className="size-4 shrink-0" /> : null)}
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.hint ? <span className="shrink-0 text-xs text-subtle">{item.hint}</span> : null}
          {item.checked ? <AppIcon name="check" className="size-4 shrink-0 text-button" /> : null}
        </button>
      </li>)}
    </ul>
  </details>
}
