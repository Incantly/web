'use client'

import { useEffect, useState } from 'react'

export type WorkspaceThemePreference = 'system' | 'light' | 'dark'
export type ResolvedWorkspaceTheme = 'light' | 'dark'

const STORAGE_KEY = 'incantly:workspace-theme'
export const WORKSPACE_THEME_EVENT = 'incantly:workspace-theme-change'

function isPreference(value: string | null): value is WorkspaceThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}

export function readThemePreference(): WorkspaceThemePreference {
  if (typeof window === 'undefined') return 'system'
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return isPreference(raw) ? raw : 'system'
  } catch {
    return 'system'
  }
}

export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveWorkspaceTheme(pref: WorkspaceThemePreference): ResolvedWorkspaceTheme {
  if (pref === 'dark') return 'dark'
  if (pref === 'light') return 'light'
  return systemPrefersDark() ? 'dark' : 'light'
}

export function applyWorkspaceTheme(pref: WorkspaceThemePreference): ResolvedWorkspaceTheme {
  const resolved = resolveWorkspaceTheme(pref)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.workspaceTheme = resolved
    // Keep `.dark` in sync so Tiptap UI primitives (menus, popovers, color pickers,
    // table handles, slash menus) automatically use their dark-mode palette.
    document.documentElement.classList.toggle('dark', resolved === 'dark')
  }
  return resolved
}

export function clearWorkspaceTheme(): void {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.workspaceTheme
    document.documentElement.classList.remove('dark')
  }
}

export function writeThemePreference(pref: WorkspaceThemePreference): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    /* ignore storage failures */
  }
  const resolved = applyWorkspaceTheme(pref)
  window.dispatchEvent(new CustomEvent(WORKSPACE_THEME_EVENT, { detail: { pref, resolved } }))
}

/**
 * Syncs `data-workspace-theme` on `<html>` while the Notes/Workspace app is mounted,
 * following the user's Settings preference (defaulting to the OS `prefers-color-scheme`),
 * and cleans up on unmount so the marketing landing page stays in its own light theme.
 */
export function useWorkspaceThemeSync(): void {
  useEffect(() => {
    const sync = () => {
      applyWorkspaceTheme(readThemePreference())
    }
    sync()

    const media = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null
    const onMediaChange = () => {
      if (readThemePreference() === 'system') {
        const resolved = applyWorkspaceTheme('system')
        window.dispatchEvent(new CustomEvent(WORKSPACE_THEME_EVENT, { detail: { pref: 'system', resolved } }))
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) sync()
    }

    media?.addEventListener('change', onMediaChange)
    window.addEventListener('storage', onStorage)
    window.addEventListener(WORKSPACE_THEME_EVENT, sync)

    return () => {
      media?.removeEventListener('change', onMediaChange)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(WORKSPACE_THEME_EVENT, sync)
      clearWorkspaceTheme()
    }
  }, [])
}

/** React state hook for the Appearance control in Settings. */
export function useWorkspaceThemePreference() {
  const [preference, setPreference] = useState<WorkspaceThemePreference>(() => readThemePreference())
  const [resolved, setResolved] = useState<ResolvedWorkspaceTheme>(() => resolveWorkspaceTheme(readThemePreference()))

  useEffect(() => {
    const update = () => {
      const nextPref = readThemePreference()
      setPreference(nextPref)
      setResolved(resolveWorkspaceTheme(nextPref))
    }
    window.addEventListener(WORKSPACE_THEME_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(WORKSPACE_THEME_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  const select = (next: WorkspaceThemePreference) => {
    setPreference(next)
    setResolved(resolveWorkspaceTheme(next))
    writeThemePreference(next)
  }

  return { preference, resolved, select }
}
