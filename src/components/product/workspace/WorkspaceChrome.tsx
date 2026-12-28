'use client'

import { useEffect, useState } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { ThinkingStatus } from '../assistant/ThinkingStates'
import { useAssistant } from '@/hooks/use-assistant'
import { useBilling } from '@/hooks/use-billing'
import { useImports } from '@/hooks/use-imports'
import { useLibrary } from '@/hooks/use-library'
import { useNavigation } from '@/hooks/use-navigation'
import { useNotes } from '@/hooks/use-notes'
import { useSpaces } from '@/hooks/use-spaces'
import { useWorkspaceUI } from '@/hooks/use-workspace-ui'
import { AssistantMascotButton } from './AssistantMascotButton'
import { CommandSearch } from './CommandSearch'
import { MascotCustomizerModal } from './MascotCustomizerModal'
import { NotificationsBell } from './NotificationsBell'
import { AddSourceDialog, SpaceFormDialog } from './dialogs'
import { ImportDialog, ImportTray } from './imports'
import { SettingsDialog } from './SettingsDialog'
import { ShareDialog } from './ShareDialog'
import { Sidebar, type NewAction } from './Sidebar'
import { useCurrentUser } from '../SessionGate'
import { SourceDrawer } from './LibraryView'
import { PlansDialog } from './PlansDialog'
import { OfflineBanner } from './ui'

/**
 * Connection state for the workspace. Background refreshes pause on their own while offline or hidden
 * (TanStack Query's online and focus managers) and resume on reconnect; note sync flushes then too.
 */
export function useOnline() {
  const [online, setOnline] = useState(true)
  const [backOnline, setBackOnline] = useState(false)
  useEffect(() => {
    let timer: number | undefined
    let previous = true
    const update = () => {
      const next = navigator.onLine
      if (next && !previous) { setBackOnline(true); window.clearTimeout(timer); timer = window.setTimeout(() => setBackOnline(false), 2000) }
      previous = next
      setOnline(next)
    }
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); window.clearTimeout(timer) }
  }, [])
  return { online, backOnline }
}

/**
 * Inline top-bar save & connection status:
 * - When offline, replaces "Saved" with red "Offline" (no top banner bar).
 * - When reconnecting, runs the sidebar AI shimmer-wave + cross-blur transition into green "Online",
 *   then smoothly transitions to "Saved" (or the current save state).
 */
export function SaveStatusIndicator({
  label,
  icon,
  tone = 'text-muted',
}: {
  label: string
  icon: IconName
  tone?: string
}) {
  const { online, backOnline } = useOnline()
  const displayLabel = !online ? 'Offline' : backOnline ? 'Online' : label
  const displayIcon: IconName = !online ? 'alert' : backOnline ? 'checkCircle' : icon
  const displayTone = !online
    ? 'text-red-600 dark:text-red-400'
    : backOnline
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone
  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={displayLabel}
      className={`flex min-h-11 items-center gap-1.5 px-1.5 text-xs transition-colors duration-200 ${displayTone}`}
    >
      <AppIcon name={displayIcon} className="size-4 shrink-0" />
      <span className="hidden sm:inline-flex sm:items-center">
        <ThinkingStatus
          label={displayLabel}
          compact
          shimmer={backOnline}
          inheritColor={!online || backOnline}
        />
      </span>
    </span>
  )
}

/**
 * Inline top-bar connection status for non-note views (Home, Spaces, Library, All Notes, Shared):
 * - Hidden while online.
 * - When offline, shows red "Offline".
 * - When reconnecting, runs the same shimmer-wave + cross-blur transition into green "Online", then hides.
 */
export function ConnectionStatusIndicator() {
  const { online, backOnline } = useOnline()
  if (online && !backOnline) return null
  const displayLabel = !online ? 'Offline' : 'Online'
  const displayIcon: IconName = !online ? 'alert' : 'checkCircle'
  const displayTone = !online
    ? 'text-red-600 dark:text-red-400'
    : 'text-emerald-600 dark:text-emerald-400'
  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={displayLabel}
      className={`flex min-h-11 items-center gap-1.5 px-1.5 text-xs transition-colors duration-200 ${displayTone}`}
    >
      <AppIcon name={displayIcon} className="size-4 shrink-0" />
      <span className="hidden sm:inline-flex sm:items-center">
        <ThinkingStatus label={displayLabel} compact shimmer={backOnline} inheritColor />
      </span>
    </span>
  )
}

/** Offline notice (or a brief "back online"), shown above the top bar. */
export function ConnectionBanner() {
  const { online, backOnline } = useOnline()
  return online ? (backOnline ? <OfflineBanner reconnected /> : null) : <OfflineBanner />
}

/** Sidebar toggles at the start of the top bar: a sheet on phones, the rail on desktop. */
export function TopBarLeading() {
  const { mobileOpen, openMobileSidebar, rail } = useWorkspaceUI()
  return <>
    <button type="button" onClick={openMobileSidebar} className="grid size-11 shrink-0 place-items-center rounded-lg text-foreground hover:bg-surface lg:hidden" aria-label="Open sidebar" aria-controls="workspace-mobile-sidebar" aria-expanded={mobileOpen}><AppIcon name="panel" className="size-5" /></button>
    <button type="button" onClick={rail.toggle}
      // The pin control counts as part of the hover zone, so reaching for it keeps the rail open.
      onPointerEnter={(event) => { if (rail.collapsed && rail.peek && event.pointerType === 'mouse') rail.schedulePeek(true) }}
      onPointerLeave={(event) => { if (rail.collapsed && event.pointerType === 'mouse') rail.schedulePeek(false) }}
      className="hidden size-11 place-items-center rounded-lg text-foreground hover:bg-surface lg:grid" aria-label={rail.collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={`${rail.collapsed ? 'Expand' : 'Collapse'} sidebar (⌘\\)`} aria-controls="workspace-sidebar" aria-expanded={!rail.collapsed}><AppIcon name="panel" className="size-5" /></button>
  </>
}

/** Chat (on a note), mascot customizer (on Home only), and notifications at the end of the top bar. */
export function TopBarTrailing() {
  const { view } = useNavigation()
  const { toggleAssistant } = useWorkspaceUI()
  const { available, open } = useAssistant()
  const [customizerOpen, setCustomizerOpen] = useState(false)
  const showCustomizer = !available && view === 'home'
  return <>
    {available ? <AssistantMascotButton open={open} onClick={toggleAssistant} /> : null}
    {showCustomizer ? (
      <>
        <AssistantMascotButton
          open={customizerOpen}
          onClick={() => setCustomizerOpen(true)}
          label="Customize mascot"
        />
        {customizerOpen ? (
          <MascotCustomizerModal
            open
            onClose={() => setCustomizerOpen(false)}
          />
        ) : null}
      </>
    ) : null}
    <NotificationsBell />
  </>
}

/**
 * The sidebar fed from the feature contexts. `Sidebar` itself stays props-only because the
 * landing page's showcase renders it with demo data.
 */
export function WorkspaceSidebar({ collapsed, onClose }: { collapsed?: boolean; onClose?: () => void }) {
  const { view, navigate, openSource } = useNavigation()
  const { notes, createNote } = useNotes()
  const { spaces, activeSpace, linkSource } = useSpaces()
  const { sources } = useLibrary()
  const { openDialog, openImport, openSettings, openSearch, openPlans, closeMobileSidebar } = useWorkspaceUI()
  const billing = useBilling()
  const plan = billing.ready ? { label: `${billing.planName} plan`, onUpgrade: billing.showUpgrade ? openPlans : undefined } : undefined
  function onNew(action: NewAction) {
    closeMobileSidebar()
    if (action === 'note') createNote({ spaceId: activeSpace?.status === 'ACTIVE' ? activeSpace.id : null })
    if (action === 'space') openDialog('space')
    if (action === 'source') openDialog('source')
    if (action === 'import-file') openImport({ mode: 'file' })
    if (action === 'import-url') openImport({ mode: 'url' })
  }
  return <Sidebar view={view} notes={notes} spaces={spaces} sources={sources} navigate={navigate} onNew={onNew} onOpenSource={openSource} onOpenSettings={openSettings} onOpenSearch={openSearch} onLinkSource={linkSource} plan={plan} collapsed={collapsed} onClose={onClose} />
}

/** Every workspace-level dialog and tray, driven by the UI context. */
export function WorkspaceDialogs() {
  const user = useCurrentUser()
  const ui = useWorkspaceUI()
  const { navigate, openNote, openSourceId, openSource } = useNavigation()
  const { notes } = useNotes()
  const { spaces, activeSpace, createSpace } = useSpaces()
  const { sources, addSource } = useLibrary()
  const { tracker } = useImports()
  return <>
    <CommandSearch />
    <SettingsDialog open={ui.settingsOpen} section={ui.settingsSection} onClose={ui.closeSettings} />
    <PlansDialog />
    <ImportDialog open={Boolean(ui.importRequest)} mode={ui.importRequest?.mode ?? 'file'} intoNote={ui.importRequest?.intoNote} onClose={ui.closeImport} onStarted={tracker.track} />
    <ImportTray tracker={tracker} onOpenNote={(noteId) => openNote(noteId)} />
    <SpaceFormDialog open={ui.dialog === 'space'} onClose={ui.closeDialog} onSubmit={createSpace} />
    <AddSourceDialog open={ui.dialog === 'source'} onClose={ui.closeDialog} spaces={spaces} notes={notes} defaultSpaceId={activeSpace?.status === 'ACTIVE' ? activeSpace.id : undefined} onSubmit={addSource} />
    <SourceDrawer userId={user.id} sourceId={openSourceId} listed={sources.find((source) => source.id === openSourceId)} spaces={spaces} navigate={navigate} onClose={() => openSource(null)} />
    <ShareDialog />
  </>
}
