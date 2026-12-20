'use client'

import { useId, type CSSProperties } from 'react'
import { useGlassArt } from '@/hooks/use-glass-art'
import { useGlassFolder } from '@/hooks/use-glass-folder'
import { BACK_MASK, BACK_PATH, FOLDER, FRONT_MASK, FRONT_HEIGHT, FRONT_PATH, fanSlot, hashString, sheetJitter, type ArtName } from './glassArtModel'

export type FolderSheet = { id: string; name: string; meta?: string; onSelect: () => void }
export type FolderMenuItem = { label: string; onSelect: () => void; danger?: boolean }

type GlassFolderProps = {
  label: string
  meta: string
  art: ArtName | 'none'
  seed?: number
  sheets: FolderSheet[]
  action?: 'add' | 'more' | 'none'
  onAdd?: () => void
  addLabel?: string
  menu?: FolderMenuItem[]
  labelPlacement?: 'bottom-left' | 'top-left'
  appearDelay?: number
}

function FolderArt({ art, seed, scale }: { art: ArtName; seed: number; scale: number }) {
  const density = Math.min(1.5, Math.max(1, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)) * scale
  const width = FOLDER.width + 24, height = FOLDER.height + 24
  const { ref, ready } = useGlassArt(art, seed, width, height, density)
  return <canvas ref={ref} aria-hidden="true" className="gf-art" data-ready={ready || undefined} style={{ width, height }} />
}

/** Ruled lines that stand for a note's text on a paper sheet. */
export function SheetLines() {
  return <span className="gf-lines" aria-hidden="true"><i style={{ width: '86%' }} /><i style={{ width: '92%' }} /><i style={{ width: '64%' }} /><i style={{ width: '88%' }} /><i style={{ width: '42%' }} /></span>
}

/**
 * A glass folder: painted art behind frosted glass, with paper sheets peeking out of the pocket.
 * Hover leans the glass and lifts the sheets; a click fans them out so each can be opened.
 */
export function GlassFolder({ label, meta, art, seed = 3, sheets, action = 'more', onAdd, addLabel, menu = [], labelPlacement = 'bottom-left', appearDelay = 0 }: GlassFolderProps) {
  const uid = useId().replace(/:/g, '')
  const { rootRef, filesRef, hitRef, keyRef, menuRef, ...folder } = useGlassFolder({ appearDelay })
  const shown = sheets.slice(0, FOLDER.maxSheets)
  const items = [{ label: folder.open ? 'Close folder' : 'Open folder', onSelect: folder.toggle }, ...menu]
  const count = sheets.length
  return <div ref={rootRef} className="gf-root" data-open={folder.open || undefined} data-entered={folder.entered || undefined} data-place={labelPlacement}
    style={{ height: (FOLDER.height + FOLDER.top) * folder.scale }}>
    <div className="gf-stage" style={{ transform: `translateY(${FOLDER.top * folder.scale}px) scale(${folder.scale})` }}>
      <div className="gf-tilt">
        <div className="gf-shadow" aria-hidden="true" />
        <div className="gf-back" style={{ WebkitMask: BACK_MASK, mask: BACK_MASK }} aria-hidden="true">
          {art !== 'none' ? <FolderArt art={art} seed={seed} scale={folder.scale} /> : null}
          <div className="gf-back-sheen" />
        </div>
        <svg className="gf-rim gf-back-rim" viewBox={`0 0 ${FOLDER.width} ${FOLDER.height}`} aria-hidden="true"><path d={BACK_PATH} /></svg>
        <div ref={filesRef} className="gf-files" role="list" aria-label={`${label} contents`}>
          {shown.map((sheet, index) => {
            const jitter = sheetJitter(sheet.id)
            return <div key={sheet.id} role="listitem" className="gf-sheet-slot">
              <button type="button" className="gf-sheet" onClick={sheet.onSelect} aria-label={`Open ${sheet.name}`}
                style={{ '--gf-slot': fanSlot(index, shown.length), '--gf-depth': shown.length - 1 - index, '--gf-jx': `${jitter.x.toFixed(2)}px`, '--gf-jr': `${jitter.turn.toFixed(2)}deg`, zIndex: index + 1 } as CSSProperties}>
                <SheetLines />
                <span className="gf-sheet-head"><span className="gf-sheet-name">{sheet.name}</span>{sheet.meta ? <span className="gf-sheet-meta">{sheet.meta}</span> : null}</span>
              </button>
            </div>
          })}
        </div>
        <div className="gf-front" style={{ WebkitMask: FRONT_MASK, mask: FRONT_MASK }}>
          <div className="gf-tint" aria-hidden="true" />
          <div className="gf-spec" aria-hidden="true" />
          <svg className="gf-rim gf-front-rim" viewBox={`0 0 ${FOLDER.width} ${FRONT_HEIGHT}`} aria-hidden="true">
            <defs><linearGradient id={`gf-rim-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopOpacity="0.95" /><stop offset="0.35" stopOpacity="0.35" /><stop offset="1" stopOpacity="0.12" /></linearGradient></defs>
            <path d={FRONT_PATH} stroke={`url(#gf-rim-${uid})`} />
          </svg>
          <button ref={hitRef} type="button" className="gf-hit" aria-expanded={folder.open} aria-label={`${folder.open ? 'Close' : 'Open'} ${label}, ${count} ${count === 1 ? 'item' : 'items'}`} onClick={folder.toggle} />
          <div className="gf-label"><span className="gf-title">{label}</span><span key={meta} className="gf-meta">{meta}</span></div>
        </div>
        {action === 'add' ? <button ref={keyRef} type="button" className="gf-key gf-key--add" aria-label={addLabel ?? `Add to ${label}`} onClick={onAdd}>
          <svg className="gf-glyph gf-glyph--plus" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v15M4.5 12h15" /></svg>
        </button> : null}
        {action === 'more' ? <>
          <button ref={keyRef} type="button" className="gf-key gf-key--more" aria-label={`More options for ${label}`} aria-haspopup="menu" aria-expanded={folder.menuOpen} aria-controls={`gf-menu-${uid}`} onClick={folder.toggleMenu}>
            <svg className="gf-glyph gf-glyph--more" viewBox="0 0 30 12" aria-hidden="true"><rect x="1" y="1.5" width="8" height="9" rx="3.4" /><rect x="11" y="1.5" width="8" height="9" rx="3.4" /><rect x="21" y="1.5" width="8" height="9" rx="3.4" /></svg>
          </button>
          <div ref={menuRef} id={`gf-menu-${uid}`} role="menu" aria-label={`${label} options`} className="gf-menu" data-open={folder.menuOpen || undefined} onKeyDown={folder.onMenuKey}>
            {items.map((item) => <button key={item.label} type="button" role="menuitem" tabIndex={folder.menuOpen ? -1 : undefined} disabled={!folder.menuOpen}
              className={`gf-menu-item${'danger' in item && item.danger ? ' gf-menu-item--danger' : ''}`} onClick={() => folder.choose(item.onSelect)}>{item.label}</button>)}
          </div>
        </> : null}
      </div>
    </div>
  </div>
}

/** A stable seed for a folder's art from its id. */
export function folderSeed(id: string) {
  return hashString(id) % 997
}
