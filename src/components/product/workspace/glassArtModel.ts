/**
 * The painted marble behind a glass folder: domain-warped gradient noise mapped onto a color ramp,
 * with a soft light and fine veins. Pure and seeded, so the same Space always gets the same picture.
 * Colors are not stored here: each recipe names a `--ui-art-*` token in globals.css.
 */

export type ArtName = 'aurora' | 'ember' | 'dusk' | 'glacier' | 'verdant'

export type ArtRecipe = { style: 'streak' | 'marble'; scale: number; warp: number; angle: number; gloss: number; veins: number }

export const ART_RECIPES: Record<ArtName, ArtRecipe> = {
  aurora: { style: 'streak', scale: 0.7, warp: 1.4, angle: -0.62, gloss: 0.18, veins: 0 },
  ember: { style: 'marble', scale: 0.62, warp: 3.2, angle: -0.5, gloss: 0.55, veins: 0.6 },
  dusk: { style: 'marble', scale: 0.75, warp: 3.6, angle: 0.8, gloss: 0.5, veins: 0.5 },
  glacier: { style: 'streak', scale: 0.7, warp: 1.6, angle: 0.35, gloss: 0.25, veins: 0 },
  verdant: { style: 'marble', scale: 0.7, warp: 3.4, angle: 2.1, gloss: 0.5, veins: 0.5 },
}

export const ART_NAMES = Object.keys(ART_RECIPES) as ArtName[]

/** What a Space can store as its folder cover: a painted art, or a clear glass folder. */
export type SpaceCover = ArtName | 'clear'
export const SPACE_COVERS: readonly SpaceCover[] = [...ART_NAMES, 'clear']

/** The art a Space's folder shows: its chosen cover, else a stable pick from its id. */
export function coverArt(id: string, cover: SpaceCover | null): ArtName | 'none' {
  if (cover === 'clear') return 'none'
  return cover ?? artFor(id)
}

export type Rgb = readonly [number, number, number]

const GREY: Rgb = [128, 128, 128]

/** `#rrggbb` or `#rgb` to numbers; anything else is mid grey. */
export function parseHex(value: string): Rgb {
  let hex = value.trim().replace(/^#/, '')
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
  if (!/^[0-9a-f]{6}$/i.test(hex)) return GREY
  const n = parseInt(hex, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** A comma list from a `--ui-art-*` token, as colors. Fewer than two gives a dark-to-light ramp. */
export function parseColorList(value: string): Rgb[] {
  const colors = value.split(',').map((part) => part.trim()).filter(Boolean).map(parseHex)
  return colors.length >= 2 ? colors : [[17, 17, 17], [238, 238, 238]]
}

/** A small fast seeded random source in [0, 1). */
export function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 1831565813) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a hash of a string. */
export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Picks a stable art for an id. */
export function artFor(id: string): ArtName {
  return ART_NAMES[hashString(id) % ART_NAMES.length]
}

/** Where a sheet sits in the fan: -1 (left) to 1 (right); a single sheet sits in the middle. */
export function fanSlot(index: number, count: number): number {
  return count <= 1 ? 0 : (index / (count - 1)) * 2 - 1
}

function makeFbm(seed: number) {
  const random = rng(seed)
  const perm = new Uint8Array(512)
  const grad = new Float32Array(512)
  const order: number[] = []
  for (let i = 0; i < 256; i++) order.push(i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = order[i]
    order[i] = order[j]
    order[j] = swap
  }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255]
  for (let i = 0; i < 256; i++) {
    const angle = random() * Math.PI * 2
    grad[i * 2] = Math.cos(angle)
    grad[i * 2 + 1] = Math.sin(angle)
  }
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const xf = x - xi, yf = y - yi
    const X = xi & 255, Y = yi & 255
    const a = perm[X + perm[Y]] * 2, b = perm[X + 1 + perm[Y]] * 2
    const c = perm[X + perm[Y + 1]] * 2, d = perm[X + 1 + perm[Y + 1]] * 2
    const ga = grad[a] * xf + grad[a + 1] * yf
    const gb = grad[b] * (xf - 1) + grad[b + 1] * yf
    const gc = grad[c] * xf + grad[c + 1] * (yf - 1)
    const gd = grad[d] * (xf - 1) + grad[d + 1] * (yf - 1)
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    return ga + u * (gb - ga) + v * (gc - ga + u * (gd - gc - gb + ga))
  }
  return (x: number, y: number, octaves: number) => {
    let sum = 0, amp = 0.5
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise(x, y)
      const nx = 1.6 * x + 1.2 * y + 7.1
      y = -1.2 * x + 1.6 * y + 3.3
      x = nx
      amp *= 0.5
    }
    return sum
  }
}

export type ArtJob = { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer>; step: (rows: number) => boolean }

/**
 * A painting split into small steps so it never blocks a frame. The field is sampled at half
 * resolution, then upsampled and colored in the last step. `step(rows)` returns true when done.
 */
export function createArtJob(width: number, height: number, recipe: ArtRecipe, palette: readonly Rgb[], seed: number): ArtJob {
  const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height))
  const ramp = palette.map((c, i) => ({ t: i / (palette.length - 1), c }))
  const { scale, warp, gloss, veins } = recipe
  const streak = recipe.style === 'streak'
  const fbm = makeFbm(seed * 977 + 13)
  const random = rng(seed + 1)
  const ox = random() * 50, oy = random() * 50
  const angle = recipe.angle + (random() - 0.5) * 0.5
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const unit = Math.min(w, h)
  const fw = Math.ceil(w / 2) + 3, fh = Math.ceil(h / 2) + 3
  const field = new Float32Array(fw * fh), flow = new Float32Array(fw * fh)
  const value = new Float32Array(w * h), vein = new Float32Array(w * h)
  const pixels = new Uint8ClampedArray(new ArrayBuffer(w * h * 4))
  let row = 0

  const sampleRow = (y: number) => {
    for (let x = 0; x < fw; x++) {
      const px = ((x - 1) * 2 - w / 2) / unit, py = ((y - 1) * 2 - h / 2) / unit
      let u = (px * cos - py * sin) * scale, v = (px * sin + py * cos) * scale
      if (streak) { u *= 0.14; v *= 2.2 }
      u += ox; v += oy
      const qx = fbm(u, v, 3), qy = fbm(u + 5.2, v + 1.3, 3)
      const rx = fbm(u + warp * qx + 1.7, v + warp * qy + 9.2, 3), ry = fbm(u + warp * qx + 8.3, v + warp * qy + 2.8, 3)
      field[y * fw + x] = fbm(u + warp * rx, v + warp * ry, 4)
      flow[y * fw + x] = Math.sqrt(qx * qx + qy * qy)
    }
  }

  const upsample = () => {
    const cubic = (a: number, b: number, c: number, d: number) => (-a + 9 * b + 9 * c - d) / 16
    const wide = new Float32Array(w * fh)
    for (let y = 0; y < fh; y++) {
      const base = y * fw
      for (let x = 0; x < w; x++) {
        const m = (x >> 1) + 1
        wide[y * w + x] = x & 1 ? cubic(field[base + m - 1], field[base + m], field[base + m + 1], field[base + m + 2]) : field[base + m]
      }
    }
    for (let y = 0; y < h; y++) {
      const m = (y >> 1) + 1
      for (let x = 0; x < w; x++) {
        value[y * w + x] = y & 1 ? cubic(wide[(m - 1) * w + x], wide[m * w + x], wide[(m + 1) * w + x], wide[(m + 2) * w + x]) : wide[m * w + x]
        const c = (x >> 1) + 1
        const here = flow[m * fw + c]
        const across = x & 1 ? (here + flow[m * fw + c + 1]) / 2 : here
        const down = y & 1 ? (x & 1 ? (flow[(m + 1) * fw + c] + flow[(m + 1) * fw + c + 1]) / 2 : flow[(m + 1) * fw + c]) : across
        vein[y * w + x] = (across + down) / 2
      }
    }
  }

  const colorize = () => {
    const sample: number[] = []
    const stride = Math.max(1, Math.floor(value.length / 4096))
    for (let i = 0; i < value.length; i += stride) sample.push(value[i])
    sample.sort((a, b) => a - b)
    const lo = sample[Math.floor(sample.length * 0.02)]
    const span = 1 / (sample[Math.floor(sample.length * 0.98)] - lo || 1)
    const lx = -0.55, ly = -0.65, lz = 0.52
    const bump = span * unit * 0.012
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        let t = (value[i] - lo) * span
        t = t < 0 ? 0 : t > 1 ? 1 : t
        let k = 1
        while (k < ramp.length - 1 && ramp[k].t < t) k++
        const from = ramp[k - 1], to = ramp[k]
        let f = (t - from.t) / (to.t - from.t || 1)
        f = f < 0 ? 0 : f > 1 ? 1 : f
        f = f * f * (3 - 2 * f)
        const dx = (value[x < w - 1 ? i + 1 : i] - value[x > 0 ? i - 1 : i]) * bump
        const dy = (value[y < h - 1 ? i + w : i] - value[y > 0 ? i - w : i]) * bump
        const light = (-dx * lx - dy * ly + lz) / Math.sqrt(dx * dx + dy * dy + 1)
        const shine = Math.pow(light > 0 ? light : 0, 24) * gloss * 255
        const grain = 1 + 0.035 * Math.sin(t * 150 + vein[i] * 24)
        const line = veins * Math.max(0, 1 - Math.abs(vein[i] - 0.42) * 14) * 0.6
        const shade = (0.82 + 0.28 * light) * grain * (1 - line)
        pixels[i * 4] = (from.c[0] + (to.c[0] - from.c[0]) * f) * shade + shine
        pixels[i * 4 + 1] = (from.c[1] + (to.c[1] - from.c[1]) * f) * shade + shine
        pixels[i * 4 + 2] = (from.c[2] + (to.c[2] - from.c[2]) * f) * shade + shine
        pixels[i * 4 + 3] = 255
      }
    }
  }

  return {
    width: w,
    height: h,
    pixels,
    step(rows) {
      if (row >= fh) return true
      const end = Math.min(fh, row + Math.max(1, rows))
      while (row < end) sampleRow(row++)
      if (row < fh) return false
      upsample()
      colorize()
      return true
    },
  }
}

/** Folder geometry (stage units). The back has the tab on the right; the front glass on the left. */
export const FOLDER = { width: 340, height: 272, top: 54, frontTop: 74, sheetWidth: 272, sheetHeight: 184, maxSheets: 4 } as const
/** Folders draw at 80% of the stage size, 272px wide at most. */
export const FOLDER_SCALE = 0.8
const FRONT_H = FOLDER.height - FOLDER.frontTop
// The back stops at y 236, well above the front glass's rounded bottom corners (y 250 to 272), so no
// edge of it can show under the glass when the folder leans or tilts.
export const BACK_PATH = 'M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 236L0 236Z'
export const FRONT_PATH = `M0 22A22 22 0 0 1 22 0L118 0C144 0 146 32 172 32L318 32A22 22 0 0 1 340 54L340 ${FRONT_H - 22}A22 22 0 0 1 318 ${FRONT_H}L22 ${FRONT_H}A22 22 0 0 1 0 ${FRONT_H - 22}Z`
export const FRONT_HEIGHT = FRONT_H

/**
 * The folder shapes as CSS mask images. A mask, not `clip-path`: inside a clipping scroll container
 * Chrome drops `clip-path` from an element with `backdrop-filter`, and the blur shows as a full rectangle.
 * The SVG fill is only an alpha stencil; it never shows.
 */
function shapeMask(width: number, height: number, d: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}'><path d='${d}'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") no-repeat 0 0 / 100% 100%`
}
export const BACK_MASK = shapeMask(FOLDER.width, FOLDER.height, BACK_PATH)
/** The whole folder outline (tab and rounded bottom), for small cover swatches. */
export const SWATCH_MASK = shapeMask(FOLDER.width, FOLDER.height, 'M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z')

export const COVER_LABEL: Record<SpaceCover, string> = { aurora: 'Aurora', ember: 'Ember', dusk: 'Dusk', glacier: 'Glacier', verdant: 'Verdant', clear: 'Clear glass' }

/** A cover for a new Space, picked from the painted ones. */
export function randomCover(random: () => number = Math.random): SpaceCover {
  return ART_NAMES[Math.floor(random() * ART_NAMES.length) % ART_NAMES.length]
}
export const FRONT_MASK = shapeMask(FOLDER.width, FRONT_H, FRONT_PATH)

/** Small per-sheet jitter so a stack looks hand-placed: x offset in px and a turn in degrees. */
export function sheetJitter(key: string): { x: number; turn: number } {
  const random = rng(hashString(key))
  return { x: (random() - 0.5) * 10, turn: (random() - 0.5) * 3.2 }
}
