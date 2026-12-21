'use client'

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { AppIcon, type IconName } from '../AppIcon'
import { BoardToolIcon } from './BoardToolIcon'
import { railPosition, type RailTile } from './boardPageRailModel'

export type PageRailActions = {
  goTo: (id: string) => void
  add: () => void
  rename: (id: string) => void
  duplicate: (id: string) => void
  remove: (id: string) => void
  /** Deleting needs a second page. */
  canRemove: boolean
}

type MenuItem = { label: string; icon: IconName; destructive?: boolean; disabled?: boolean; run: () => void }

/** A page's rename, duplicate and delete, opened from its ··· or a right click. Drawn outside the rail's scroller so it is not cut off. */
function TileMenu({ top, items, onClose }: { top: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLUListElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
    const onPointer = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose() }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [onClose])
  return <ul ref={ref} role="menu" style={{ top }} className="gloss-panel gloss-pop absolute right-full z-30 mr-2 w-48 rounded-2xl p-1.5">
    {items.map((item) => <li key={item.label} role="none">
      <button type="button" role="menuitem" disabled={item.disabled} onClick={() => { onClose(); item.run() }}
        className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-sm transition-colors hover:bg-foreground/[0.07] disabled:cursor-not-allowed disabled:opacity-50 ${item.destructive ? 'text-danger' : 'text-foreground'}`}>
        <AppIcon name={item.icon} className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{item.label}</span>
      </button>
    </li>)}
  </ul>
}

/**
 * A notebook's pages down the right edge of the board: a small picture of each with its number, the current one ringed,
 * "+" to add a page. Folds to a strip of numbers. Each tile's ··· (or a right click) renames, duplicates or deletes it.
 */
export function BoardPageRail({ tiles, actions }: { tiles: RailTile[]; actions: PageRailActions }) {
  const [folded, setFolded] = useState(false)
  const [menu, setMenu] = useState<{ id: string; top: number } | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const current = useRef<HTMLLIElement>(null)
  const currentId = tiles.find((tile) => tile.current)?.id

  // The current page stays in view as pages are added or flipped.
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }) }, [currentId, tiles.length, folded])

  const openMenu = (id: string, event: MouseEvent<HTMLElement>) => {
    const box = frame.current?.getBoundingClientRect()
    const tile = event.currentTarget.closest('li')?.getBoundingClientRect()
    setMenu({ id, top: box && tile ? Math.max(0, tile.top - box.top) : 0 })
  }
  const menuItems = (id: string): MenuItem[] => [
    { label: 'Rename page…', icon: 'edit', run: () => actions.rename(id) },
    { label: 'Duplicate page', icon: 'copy', run: () => actions.duplicate(id) },
    { label: 'Delete page…', icon: 'trash', destructive: true, disabled: !actions.canRemove, run: () => actions.remove(id) },
  ]
  const closeMenu = useCallback(() => setMenu(null), [])
  const position = railPosition(tiles)

  return <nav ref={frame} aria-label="Pages" className="pointer-events-auto relative flex max-h-full min-h-0 shrink-0 flex-col items-center rounded-2xl bg-raised/70 py-1 ring-1 ring-foreground/[0.06]">
    <button type="button" aria-pressed={folded} aria-label={folded ? 'Show page pictures' : 'Fold pages'} title={folded ? 'Show page pictures' : 'Fold pages'}
      onClick={() => setFolded((value) => !value)} className="hidden size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-foreground/[0.06] hover:text-foreground sm:grid pointer-coarse:size-11">
      <BoardToolIcon id="rail" className="size-4" />
    </button>
    <span className="px-1 pb-0.5 text-[0.65rem] tabular-nums text-subtle" aria-live="polite">{position}</span>
    <ol className={`flex min-h-0 flex-col items-center overflow-y-auto overscroll-contain [scrollbar-width:none] ${folded ? 'gap-0.5 px-1' : 'gap-2 px-1.5 max-sm:gap-0.5 max-sm:px-1'}`}>
      {tiles.map((tile) => <li key={tile.id} ref={tile.current ? current : undefined} className="group relative shrink-0" onContextMenu={(event) => { event.preventDefault(); openMenu(tile.id, event) }}>
        <button type="button" aria-current={tile.current ? 'page' : undefined} aria-label={`${tile.label}, page ${tile.number} of ${tiles.length}`} title={tile.label}
          onClick={() => actions.goTo(tile.id)} className={folded ? numberKey(tile.current) : `${numberKey(tile.current)} sm:hidden`}>
          {tile.number}
        </button>
        {folded ? null : <button type="button" aria-current={tile.current ? 'page' : undefined} aria-label={`${tile.label}, page ${tile.number} of ${tiles.length}`} title={tile.label}
          onClick={() => actions.goTo(tile.id)} className="hidden flex-col items-center gap-1 rounded-lg p-0.5 sm:flex">
          {tile.picture
            // A local PNG data URL from the board: nothing for the image optimizer to fetch.
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={tile.picture} alt="" width={48} height={64} className={`block h-16 w-12 rounded-md bg-raised object-contain ${tileRing(tile.current)}`} />
            : <span aria-hidden="true" className={`block h-16 w-12 rounded-md bg-raised ${tileRing(tile.current)}`} />}
          <span className={`text-[0.65rem] tabular-nums leading-none ${tile.current ? 'font-semibold text-button' : 'text-muted'}`}>{tile.number}</span>
        </button>}
        <button type="button" aria-label={`Actions for ${tile.label}`} aria-haspopup="menu" aria-expanded={menu?.id === tile.id}
          onClick={(event) => openMenu(tile.id, event)}
          className={`absolute right-0 top-0 grid size-6 place-items-center rounded-md bg-raised/90 text-muted opacity-0 ring-1 ring-foreground/10 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 motion-reduce:transition-none ${folded ? 'hidden' : 'max-sm:hidden pointer-coarse:opacity-100'} ${menu?.id === tile.id ? 'opacity-100' : ''}`}>
          <AppIcon name="more" className="size-3.5" />
        </button>
      </li>)}
    </ol>
    <button type="button" aria-label="Add page" title="Add page" onClick={actions.add} className="mt-1 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-foreground/[0.06] hover:text-foreground pointer-coarse:size-11">
      <AppIcon name="plus" className="size-4" />
    </button>
    {menu ? <TileMenu top={menu.top} items={menuItems(menu.id)} onClose={closeMenu} /> : null}
  </nav>
}

const tileRing = (current: boolean) => (current ? 'ring-2 ring-button' : 'ring-1 ring-foreground/10 group-hover:ring-foreground/25')
const numberKey = (current: boolean) =>
  `grid size-9 place-items-center rounded-lg text-xs tabular-nums transition-colors motion-reduce:transition-none pointer-coarse:size-11 ${current ? 'bg-button/15 font-semibold text-button' : 'text-muted hover:bg-foreground/[0.06] hover:text-foreground'}`
