'use client'

import { useEffect } from 'react'

const RELOAD_KEY = 'incantly:chunk-reload-at'
const RELOAD_COOLDOWN_MS = 30_000

function isChunkLoadError(error: Error): boolean {
  const text = `${error.name} ${error.message}`
  return /ChunkLoadError|Loading chunk .* failed|Failed to fetch dynamically imported module/i.test(text)
}

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    if (!isChunkLoadError(error)) return
    try {
      const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? '0')
      if (Date.now() - last > RELOAD_COOLDOWN_MS) {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
        window.location.reload()
      }
    } catch {
      window.location.reload()
    }
  }, [error])

  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-6 text-center text-foreground">
      <div className="max-w-sm space-y-4">
        <h1 className="font-display text-2xl font-medium">This page couldn’t load</h1>
        <p className="text-sm text-muted">
          A new version of Incantly may have just rolled out. Reload to get the latest version.
        </p>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-button px-4 py-2 text-sm font-semibold text-inverse hover:bg-button-hover"
          >
            Reload page
          </button>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-xl border border-default bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-raised"
          >
            Try again
          </button>
        </div>
      </div>
    </main>
  )
}
