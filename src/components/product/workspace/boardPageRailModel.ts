/** A notebook's page rail as plain data: one tile per page with its number, picture and whether it is current. */

export type RailTile = { id: string; number: number; label: string; current: boolean; picture: string | null }

/** The pages' size in the rail, in pixels: a 3 by 4 sheet, drawn at twice the size it shows. */
export const RAIL_PICTURE = { width: 96, height: 128 } as const

/** How long after the last change on a page its picture is drawn again. */
export const RAIL_REFRESH_MS = 800

export function railTiles(pages: readonly { id: string; name: string }[], current: string | null, pictures: Readonly<Record<string, string>>): RailTile[] {
  return pages.map((page, at) => ({
    id: page.id,
    number: at + 1,
    label: page.name.trim() || `Page ${at + 1}`,
    current: page.id === current,
    picture: pictures[page.id] ?? null,
  }))
}

/** New pictures over the old, keeping only pages that still exist (a deleted page's picture is dropped). */
export function mergePictures(previous: Readonly<Record<string, string>>, next: Readonly<Record<string, string>>, live: readonly string[]): Record<string, string> {
  const merged: Record<string, string> = {}
  for (const id of live) {
    const picture = next[id] ?? previous[id]
    if (picture) merged[id] = picture
  }
  return merged
}

/** Where the notebook is, for the folded rail: "2 / 5". */
export const railPosition = (tiles: readonly RailTile[]) => `${(tiles.findIndex((tile) => tile.current) + 1) || 1} / ${tiles.length}`
