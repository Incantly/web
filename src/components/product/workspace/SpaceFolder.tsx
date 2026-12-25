'use client'

import { useSpaceFolder } from '@/hooks/use-space-folder'
import { SelectionCheckbox } from './bulkSelection'
import { GlassFolder } from './GlassFolder'
import type { SpaceRecord } from './model'

/** A Space drawn as a glass folder, with its newest notes as sheets. */
export function SpaceFolder({
  space,
  appearDelay = 0,
  selected = false,
  selectionActive = false,
  onToggleSelect,
}: {
  space: SpaceRecord
  appearDelay?: number
  selected?: boolean
  selectionActive?: boolean
  onToggleSelect?: (shiftKey: boolean) => void
}) {
  const folder = useSpaceFolder(space)
  if (!onToggleSelect) {
    return <GlassFolder label={folder.label} meta={folder.meta} art={folder.art} seed={folder.seed} sheets={folder.sheets} action="more" menu={folder.menu} appearDelay={appearDelay} />
  }
  return (
    <div className={`group relative w-full rounded-2xl transition-shadow ${selected ? 'ring-2 ring-button ring-offset-2 ring-offset-canvas' : ''}`}>
      <GlassFolder label={folder.label} meta={folder.meta} art={folder.art} seed={folder.seed} sheets={folder.sheets} action="more" menu={folder.menu} appearDelay={appearDelay} />
      {selectionActive ? (
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onToggleSelect(event.shiftKey)
          }}
          aria-label={`${selected ? 'Deselect' : 'Select'} ${space.name}`}
          className="absolute inset-0 z-[5] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
      ) : null}
      <div className="absolute left-3 top-3 z-[6]">
        <SelectionCheckbox
          variant="card"
          checked={selected}
          alwaysVisible={selectionActive}
          onToggle={onToggleSelect}
          label={`${selected ? 'Deselect' : 'Select'} ${space.name}`}
        />
      </div>
    </div>
  )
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
