'use client'

import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { authClient } from '../../lib/auth-client'
import type { WorkspaceView } from './workspace/model'

export type CurrentUser = { id: string; name: string; email: string }

const CurrentUserContext = createContext<CurrentUser | null>(null)

/** The signed-in user. Only usable inside `SessionGate`. */
export function useCurrentUser(): CurrentUser {
  const user = useContext(CurrentUserContext)
  if (!user) throw new Error('useCurrentUser must be used inside SessionGate')
  return user
}

/** Supplies a fixed user without a session check, for read-only previews like the landing showcase. */
export function CurrentUserProvider({ user, children }: { user: CurrentUser; children: ReactNode }) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>
}

function signInUrl() {
  const next = window.location.pathname + window.location.search
  return new URL(`/auth?next=${encodeURIComponent(next)}`, window.location.origin).href
}

function GateScreen({ children }: { children: ReactNode }) {
  return <main className="grid min-h-svh place-items-center bg-surface px-4">{children}</main>
}

function HomeSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
      <div className="space-y-2.5">
        <div className="h-9 w-64 animate-pulse rounded-xl bg-foreground/[0.08]" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
      </div>
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex min-h-[10rem] flex-col justify-between rounded-[1.25rem] border border-default bg-surface/60 p-4 sm:min-h-[11rem] sm:p-5">
            <div className="flex items-start justify-between">
              <div className="size-10 animate-pulse rounded-xl bg-foreground/[0.07]" />
              <div className="size-7 animate-pulse rounded-full bg-foreground/[0.06]" />
            </div>
            <div className="space-y-2">
              <div className="h-4 w-24 animate-pulse rounded bg-foreground/[0.08]" />
              <div className="h-3 w-full animate-pulse rounded bg-foreground/[0.05]" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-10">
        <div className="h-7 w-28 animate-pulse rounded-lg bg-foreground/[0.08]" />
        <div className="mt-4 flex gap-3">
          <div className="h-8 w-16 animate-pulse rounded-lg bg-foreground/[0.06]" />
          <div className="h-8 w-16 animate-pulse rounded-lg bg-foreground/[0.05]" />
          <div className="h-8 w-16 animate-pulse rounded-lg bg-foreground/[0.05]" />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="gf-tile pointer-events-none select-none">
              <div className="flex min-h-11 items-center gap-2.5 px-3 pt-1.5">
                <span className="size-6 shrink-0 animate-pulse rounded-md bg-foreground/[0.08]" />
                <span className="h-3.5 w-2/3 animate-pulse rounded-md bg-foreground/[0.08]" />
              </div>
              <div className="gf-tile-page">
                <div className="space-y-2 px-4 pt-3.5">
                  <span className="block h-3 w-3/4 animate-pulse rounded bg-foreground/[0.08]" />
                  <span className="block h-2 w-full animate-pulse rounded bg-foreground/[0.06]" />
                  <span className="block h-2 w-5/6 animate-pulse rounded bg-foreground/[0.06]" />
                </div>
              </div>
              <div className="flex min-h-8 items-center px-3 pb-1">
                <span className="h-2.5 w-1/2 animate-pulse rounded bg-foreground/[0.06]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function SpacesSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-36 animate-pulse rounded-xl bg-foreground/[0.08]" />
          <div className="h-4 w-64 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
        </div>
        <div className="h-10 w-28 animate-pulse rounded-xl bg-foreground/[0.07]" />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-44 animate-pulse rounded-[1.4rem] border border-default bg-surface/70 p-5">
            <div className="mt-16 h-5 w-36 rounded-lg bg-foreground/[0.08]" />
            <div className="mt-2 h-3.5 w-24 rounded bg-foreground/[0.05]" />
          </div>
        ))}
      </div>
    </div>
  )
}

function SpaceDetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-9 w-56 animate-pulse rounded-xl bg-foreground/[0.08]" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
        </div>
        <div className="h-10 w-28 animate-pulse rounded-xl bg-foreground/[0.07]" />
      </div>
      <div className="mt-7 flex gap-5 border-b border-default pb-3">
        {[64, 72, 60].map((w) => (
          <div key={w} className="h-5 animate-pulse rounded bg-foreground/[0.07]" style={{ width: `${w}px` }} />
        ))}
      </div>
      <div className="mt-4 divide-y divide-default">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-3.5">
            <div className="size-8 shrink-0 animate-pulse rounded-lg bg-foreground/[0.07]" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-foreground/[0.08]" />
            <div className="ml-auto h-4 w-20 animate-pulse rounded bg-foreground/[0.05]" />
          </div>
        ))}
      </div>
    </div>
  )
}

function ListPageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-40 animate-pulse rounded-xl bg-foreground/[0.08]" />
          <div className="h-4 w-64 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
        </div>
        <div className="h-10 w-28 animate-pulse rounded-xl bg-foreground/[0.07]" />
      </div>
      <div className="mt-6 flex items-center gap-3">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-foreground/[0.06]" />
        <div className="ml-auto h-9 w-20 animate-pulse rounded-xl bg-foreground/[0.06]" />
      </div>
      <div className="mt-6 divide-y divide-default border-y border-default">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-3.5">
            <div className="size-8 shrink-0 animate-pulse rounded-lg bg-foreground/[0.07]" />
            <div className="h-4 w-2/5 animate-pulse rounded bg-foreground/[0.08]" />
            <div className="ml-auto h-4 w-24 animate-pulse rounded bg-foreground/[0.05]" />
          </div>
        ))}
      </div>
    </div>
  )
}

function NoteEditorSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[46rem] px-5 py-12 sm:px-8">
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-foreground/[0.08]" />
      <div className="mt-8 space-y-3.5">
        <div className="h-4 w-full animate-pulse rounded bg-foreground/[0.06]" />
        <div className="h-4 w-11/12 animate-pulse rounded bg-foreground/[0.06]" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-foreground/[0.06]" />
        <div className="mt-6 h-44 w-full animate-pulse rounded-2xl bg-foreground/[0.05]" />
        <div className="h-4 w-5/6 animate-pulse rounded bg-foreground/[0.06]" />
      </div>
    </div>
  )
}

function BoardCanvasSkeleton() {
  return (
    <div className="relative flex flex-1 items-center justify-center p-6">
      <div className="absolute left-4 top-1/2 hidden -translate-y-1/2 flex-col gap-2 rounded-2xl border border-default bg-surface/80 p-2 sm:flex">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="size-8 animate-pulse rounded-lg bg-foreground/[0.07]" />
        ))}
      </div>
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-default border-t-foreground/40 motion-reduce:animate-none" />
    </div>
  )
}

function StudyCardSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-5 py-10 sm:px-8">
      <div className="flex items-center gap-3">
        <div className="size-9 animate-pulse rounded-lg bg-foreground/[0.07]" />
        <div className="h-2 flex-1 animate-pulse rounded-full bg-foreground/[0.07]" />
        <div className="h-4 w-14 animate-pulse rounded bg-foreground/[0.06]" />
      </div>
      <div className="min-h-72 animate-pulse rounded-[1.4rem] border border-default bg-surface/70 p-8" />
      <div className="mx-auto h-11 w-48 animate-pulse rounded-xl bg-foreground/[0.08]" />
    </div>
  )
}

export function RoadmapPathSkeleton() {
  const offsets = ['translate-x-0', '-translate-x-8', '-translate-x-4', 'translate-x-6']
  return (
    <div className="mx-auto mt-6 max-w-[36rem] space-y-8 pb-16">
      {[0, 1].map((unit) => (
        <div key={unit} className="space-y-7">
          <div className="flex h-[4.5rem] items-center justify-between rounded-2xl border border-default bg-surface/80 px-4">
            <div className="space-y-2">
              <div className="h-3 w-24 animate-pulse rounded bg-foreground/[0.07]" />
              <div className="h-5 w-48 animate-pulse rounded-lg bg-foreground/[0.09]" />
            </div>
            <div className="size-9 animate-pulse rounded-xl bg-foreground/[0.07]" />
          </div>
          <div className="grid justify-items-center gap-7 py-2">
            {offsets.slice(0, unit === 0 ? 4 : 2).map((offset, i) => (
              <div key={i} className={`size-16 animate-pulse rounded-full border-4 border-default bg-foreground/[0.07] ${offset}`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function RoadmapSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2.5">
          <div className="h-3.5 w-16 animate-pulse rounded bg-foreground/[0.06]" />
          <div className="h-9 w-64 max-w-full animate-pulse rounded-xl bg-foreground/[0.08]" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-10 w-16 animate-pulse rounded-xl bg-foreground/[0.07]" />
          <div className="size-10 animate-pulse rounded-xl bg-foreground/[0.06]" />
        </div>
      </div>
      <div className="mt-5 flex items-center gap-3">
        <div className="h-3 flex-1 animate-pulse rounded-full bg-foreground/[0.07]" />
        <div className="h-4 w-20 animate-pulse rounded bg-foreground/[0.06]" />
      </div>
      <RoadmapPathSkeleton />
    </div>
  )
}

function WorkspaceViewSkeleton({ view }: { view: WorkspaceView }) {
  if (view === 'home') return <HomeSkeleton />
  if (view === 'spaces') return <SpacesSkeleton />
  if (view.startsWith('space:')) return <SpaceDetailSkeleton />
  if (view.startsWith('note:')) return <NoteEditorSkeleton />
  if (view.startsWith('board:')) return <BoardCanvasSkeleton />
  if (view.startsWith('deck:') || view.startsWith('quiz:')) return <StudyCardSkeleton />
  if (view.startsWith('roadmap:')) return <RoadmapSkeleton />
  if (view.startsWith('guide:') || view.startsWith('lesson:')) return <NoteEditorSkeleton />
  return <ListPageSkeleton />
}

/**
 * Renders protected UI only after `GET /api/auth/get-session` confirms a session.
 * The proxy cookie check is only an early redirect; this is the real gate in the browser.
 */
export function SessionGate({ children, initialView = 'home' }: { children: ReactNode; initialView?: WorkspaceView }) {
  const session = authClient.useSession()
  const user = session.data?.user
  const signedOut = !session.isPending && !session.error && !user

  useEffect(() => {
    if (signedOut) window.location.replace(signInUrl())
  }, [signedOut])

  if (user) {
    const current: CurrentUser = { id: user.id, name: user.name ?? '', email: user.email }
    return <CurrentUserContext.Provider value={current}>{children}</CurrentUserContext.Provider>
  }

  if (session.error) {
    return <GateScreen>
      <div className="max-w-sm text-center">
        <p className="font-display text-2xl text-foreground">We couldn’t load your workspace.</p>
        <p className="mt-2 text-sm text-muted">Check your connection, then try again.</p>
        <button type="button" onClick={() => { void session.refetch() }} className="gloss-btn gloss-btn--fill mt-6 min-h-11 rounded-xl bg-button px-5 text-sm font-semibold text-inverse hover:bg-button-hover">Try again</button>
      </div>
    </GateScreen>
  }

  if (signedOut) {
    return <GateScreen>
      <p role="status" className="flex items-center gap-3 text-sm text-muted">
        <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-default border-t-foreground motion-reduce:animate-none" />
        Taking you to sign in…
      </p>
    </GateScreen>
  }

  const hideSidebar = initialView.startsWith('board:')

  return (
    <main role="status" aria-label="Loading your workspace" className="min-h-svh bg-surface lg:flex lg:h-svh lg:overflow-hidden">
      {/* Sidebar rail skeleton (hidden for focus-mode boards) */}
      {hideSidebar ? null : (
        <aside className="hidden w-[17.5rem] shrink-0 flex-col gap-3 bg-surface px-3 py-3 lg:flex">
          <div className="h-11 w-32 animate-pulse rounded-lg bg-foreground/[0.06]" />
          <div className="h-11 w-full animate-pulse rounded-lg bg-raised ring-1 ring-foreground/[0.06]" />
          <div className="mt-2 space-y-1.5">
            {[72, 64, 80, 56].map((w) => (
              <div key={w} className="h-9 animate-pulse rounded-lg bg-foreground/[0.05]" style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className="mt-6 space-y-2">
            <div className="h-4 w-20 animate-pulse rounded bg-foreground/[0.06]" />
            <div className="h-9 w-4/5 animate-pulse rounded-lg bg-foreground/[0.05]" />
            <div className="h-9 w-3/4 animate-pulse rounded-lg bg-foreground/[0.05]" />
          </div>
        </aside>
      )}
      {/* Route-matched workspace skeleton */}
      <section className="flex min-h-svh flex-1 flex-col bg-raised lg:m-2 lg:min-h-0 lg:rounded-2xl lg:border lg:border-default">
        <WorkspaceViewSkeleton view={initialView} />
      </section>
    </main>
  )
}
