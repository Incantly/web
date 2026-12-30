'use client'

import { useCallback, useEffect, useState } from 'react'

export type ViewMode = 'list' | 'grid'

function readStoredViewMode(key: string, fallback: ViewMode): ViewMode {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === 'list' || raw === 'grid') return raw
  } catch {
    // Storage blocked: fall back to default.
  }
  return fallback
}

/**
 * Persists a view's list/grid layout toggle in `localStorage` so opening a note
 * and navigating back keeps the user's chosen layout.
 */
export function useViewMode(storageKey: string, defaultMode: ViewMode = 'list'): [ViewMode, (next: ViewMode) => void] {
  const [mode, setModeState] = useState<ViewMode>(() => readStoredViewMode(storageKey, defaultMode))

  useEffect(() => {
    setModeState(readStoredViewMode(storageKey, defaultMode))
  }, [storageKey, defaultMode])

  const setMode = useCallback(
    (next: ViewMode) => {
      setModeState(next)
      try {
        window.localStorage.setItem(storageKey, next)
      } catch {
        // Storage blocked: keep in-memory state.
      }
    },
    [storageKey],
  )

  return [mode, setMode]
}
