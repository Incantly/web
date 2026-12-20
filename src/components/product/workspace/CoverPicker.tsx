'use client'

import { useGlassArt } from '@/hooks/use-glass-art'
import { COVER_LABEL, SPACE_COVERS, SWATCH_MASK, type ArtName, type SpaceCover } from './glassArtModel'

const SWATCH_W = 85, SWATCH_H = 68

function SwatchArt({ art }: { art: ArtName }) {
  const density = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1)
  const { ref, ready } = useGlassArt(art, 3, SWATCH_W, SWATCH_H, density, 2)
  return <canvas ref={ref} aria-hidden="true" className={`absolute inset-0 size-full transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'}`} />
}

/** A row of small folders, one per cover; the chosen one lifts and gets a ring. */
export function CoverPicker({ value, onChange }: { value: SpaceCover; onChange: (cover: SpaceCover) => void }) {
  return <fieldset className="min-w-0">
    <legend className="block text-sm font-semibold text-foreground">Folder</legend>
    <div role="radiogroup" aria-label="Folder cover" className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
      {SPACE_COVERS.map((cover) => {
        const selected = cover === value
        return <button key={cover} type="button" role="radio" aria-checked={selected} aria-label={COVER_LABEL[cover]} title={COVER_LABEL[cover]} onClick={() => onChange(cover)}
          className={`group flex min-h-11 flex-col items-center gap-1.5 rounded-xl p-1.5 transition-[transform,background-color] duration-300 hover:-translate-y-0.5 ${selected ? 'bg-foreground/[0.06] ring-2 ring-button' : ''}`}>
          <span className={`relative block aspect-[340/272] w-full transition-transform duration-500 ${selected ? '-translate-y-0.5' : ''}`}
            style={{ WebkitMask: SWATCH_MASK, mask: SWATCH_MASK }}>
            <span className="absolute inset-0 bg-[linear-gradient(180deg,var(--ui-folder-back-top),var(--ui-folder-back-bottom))]" />
            {cover !== 'clear' ? <SwatchArt art={cover} /> : null}
            <span className="absolute inset-x-0 bottom-0 top-[27%] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ui-folder-glass)_18%,transparent),color-mix(in_srgb,var(--ui-folder-glass)_70%,transparent))] backdrop-blur-[3px]" />
          </span>
          <span className={`text-[0.7rem] leading-4 ${selected ? 'font-semibold text-foreground' : 'text-muted'}`}>{COVER_LABEL[cover]}</span>
        </button>
      })}
    </div>
  </fieldset>
}
