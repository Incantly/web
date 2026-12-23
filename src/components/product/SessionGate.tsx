'use client'

import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { authClient } from '../../lib/auth-client'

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

/**
 * Renders protected UI only after `GET /api/auth/get-session` confirms a session.
 * The proxy cookie check is only an early redirect; this is the real gate in the browser.
 */
export function SessionGate({ children }: { children: ReactNode }) {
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

  return (
    <main role="status" aria-label="Loading your workspace" className="min-h-svh bg-surface lg:flex lg:h-svh lg:overflow-hidden">
      {/* Sidebar rail skeleton */}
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
      {/* Main Notes Home content skeleton */}
      <section className="flex min-h-svh flex-1 flex-col bg-raised lg:m-2 lg:min-h-0 lg:rounded-2xl lg:border lg:border-default">
        <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
          <div className="space-y-2.5">
            <div className="h-9 w-64 animate-pulse rounded-xl bg-foreground/[0.08]" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-foreground/[0.05]" />
          </div>
          {/* 4 Start-something-new cards */}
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
          {/* Continue section with 4 GlassFile note card skeletons */}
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
      </section>
    </main>
  )
}
