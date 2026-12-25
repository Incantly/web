'use client'

import { useSpaceFolder } from '@/hooks/use-space-folder'
import { GlassFolder } from './GlassFolder'
import type { SpaceRecord } from './model'

/** A Space drawn as a glass folder, with its newest notes as sheets. */
export function SpaceFolder({ space, appearDelay = 0 }: { space: SpaceRecord; appearDelay?: number }) {
  const folder = useSpaceFolder(space)
  return <GlassFolder label={folder.label} meta={folder.meta} art={folder.art} seed={folder.seed} sheets={folder.sheets} action="more" menu={folder.menu} appearDelay={appearDelay} />
}

/** The last tile: an empty clear folder whose + key makes a new Space. */
export function NewSpaceFolder({ onAdd, appearDelay = 0 }: { onAdd: () => void; appearDelay?: number }) {
  return <GlassFolder label="New Space" meta="A course, topic or project" art="none" sheets={[]} action="add" onAdd={onAdd} addLabel="New Space" labelPlacement="top-left" appearDelay={appearDelay} />
}

/** The glossy brand-blue + key that makes a new Space. */
export function NewSpaceKey({ onClick, label = 'New Space' }: { onClick: () => void; label?: string }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className="gloss-btn gloss-btn--fill gloss-key bg-button text-inverse hover:bg-button-hover">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v15M4.5 12h15" /></svg>
  </button>
}
