'use client'

import { useSyncExternalStore } from 'react'
import {
  BODY_NAMES,
  createIncantly,
  HEAD_NAMES,
  type BodyName,
  type Colours,
  type FigureName,
  type HeadName,
  type LookName,
} from 'incantly-mascot'

export type MascotStyleId = 'none' | 'anime' | 'watercolor' | 'pixel' | 'claymation' | 'risograph'

export const MASCOT_STYLES: ReadonlyArray<{ id: MascotStyleId; label: string }> = [
  { id: 'none', label: 'Classic' },
  { id: 'anime', label: 'Anime' },
  { id: 'watercolor', label: 'Watercolor' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'claymation', label: 'Clay' },
  { id: 'risograph', label: 'Risograph' },
]

export const MASCOT_FIGURES: ReadonlyArray<{ id: FigureName; label: string }> = [
  { id: 'visitor', label: 'Classic' },
  { id: 'orbit', label: 'Round' },
  { id: 'sprout', label: 'Sprout' },
  { id: 'keeper', label: 'Keeper' },
  { id: 'sentinel', label: 'Block' },
  { id: 'lantern', label: 'Pebble' },
  { id: 'nova', label: 'Nova' },
  { id: 'atlas', label: 'Atlas' },
]

const titleCase = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

export const MASCOT_HEADS: ReadonlyArray<{ id: HeadName; label: string }> = HEAD_NAMES.map((id) => ({
  id,
  label: titleCase(id),
}))

export const MASCOT_BODIES: ReadonlyArray<{ id: BodyName; label: string }> = BODY_NAMES.map((id) => ({
  id,
  label: id === 'longneck' ? 'Long neck' : titleCase(id),
}))

export type MascotPaletteId = 'blue' | 'violet' | 'emerald' | 'coral' | 'rose' | 'amber'

export const MASCOT_PALETTES: ReadonlyArray<{
  id: MascotPaletteId
  label: string
  stops: readonly [string, string, string]
}> = [
  { id: 'blue', label: 'Incantly Blue', stops: ['#56A8FF', '#8CD0FF', '#D6EEFF'] },
  { id: 'violet', label: 'Violet', stops: ['#7C5CFF', '#A88BFF', '#E2D9FF'] },
  { id: 'emerald', label: 'Emerald', stops: ['#10B981', '#5EEAD4', '#CCFBF1'] },
  { id: 'coral', label: 'Coral', stops: ['#F97316', '#FDBA74', '#FFEDD5'] },
  { id: 'rose', label: 'Rose', stops: ['#EC4899', '#F9A8D4', '#FCE7F3'] },
  { id: 'amber', label: 'Amber', stops: ['#EAB308', '#FDE047', '#FEF9C3'] },
]

export interface MascotConfig {
  figure: FigureName
  head: HeadName
  body: BodyName
  style: MascotStyleId
  palette: MascotPaletteId
  customColor: string | null
  /** 0 to 1 */
  spikiness: number
  /** 0.2 to 1 */
  lookAmount: number
  /** 0.5 to 2 */
  lookSize: number
}

export const DEFAULT_MASCOT_CONFIG: MascotConfig = {
  figure: 'visitor',
  head: 'capsule',
  body: 'slight',
  style: 'none',
  palette: 'blue',
  customColor: null,
  spikiness: 0.3,
  lookAmount: 1,
  lookSize: 1,
}

const STORAGE_KEY = 'incantly:mascot:v1'
const VALID_STYLES = new Set<string>(MASCOT_STYLES.map((s) => s.id))
const VALID_FIGURES = new Set<string>(MASCOT_FIGURES.map((f) => f.id))
const VALID_HEADS = new Set<string>(HEAD_NAMES)
const VALID_BODIES = new Set<string>(BODY_NAMES)
const VALID_PALETTES = new Set<string>(MASCOT_PALETTES.map((p) => p.id))

function clamp(value: number, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback
}

const allowedPairCache = new Map<string, boolean>()
const figurePartsCache = new Map<FigureName, { head: HeadName; body: BodyName }>()

export function isBodyAllowedForHead(head: HeadName, body: BodyName): boolean {
  const key = `${head}:${body}`
  const cached = allowedPairCache.get(key)
  if (cached !== undefined) return cached
  let ok = false
  try {
    createIncantly({ head, body })
    ok = true
  } catch {
    ok = false
  }
  allowedPairCache.set(key, ok)
  return ok
}

function getFigureParts(figure: FigureName): { head: HeadName; body: BodyName } {
  const cached = figurePartsCache.get(figure)
  if (cached) return cached
  try {
    const state = createIncantly({ figure }).state
    const parts = { head: state.head, body: state.body }
    figurePartsCache.set(figure, parts)
    return parts
  } catch {
    return { head: DEFAULT_MASCOT_CONFIG.head, body: DEFAULT_MASCOT_CONFIG.body }
  }
}

export function resolveAllowedPair(head: HeadName, body: BodyName): { head: HeadName; body: BodyName } {
  if (isBodyAllowedForHead(head, body)) return { head, body }
  const compatibleBody = BODY_NAMES.find((b) => isBodyAllowedForHead(head, b))
  if (compatibleBody) return { head, body: compatibleBody }
  return { head: DEFAULT_MASCOT_CONFIG.head, body: DEFAULT_MASCOT_CONFIG.body }
}

function parseConfig(raw: string | null): MascotConfig {
  if (!raw) return DEFAULT_MASCOT_CONFIG
  try {
    const parsed = JSON.parse(raw) as Partial<MascotConfig>
    const figure: FigureName =
      typeof parsed.figure === 'string' && VALID_FIGURES.has(parsed.figure)
        ? (parsed.figure as FigureName)
        : DEFAULT_MASCOT_CONFIG.figure
    const figureParts = getFigureParts(figure)
    const rawHead: HeadName =
      typeof parsed.head === 'string' && VALID_HEADS.has(parsed.head)
        ? (parsed.head as HeadName)
        : figureParts.head
    const rawBody: BodyName =
      typeof parsed.body === 'string' && VALID_BODIES.has(parsed.body)
        ? (parsed.body as BodyName)
        : figureParts.body
    const pair = resolveAllowedPair(rawHead, rawBody)
    return {
      figure,
      head: pair.head,
      body: pair.body,
      style:
        typeof parsed.style === 'string' && VALID_STYLES.has(parsed.style)
          ? (parsed.style as MascotStyleId)
          : DEFAULT_MASCOT_CONFIG.style,
      palette:
        typeof parsed.palette === 'string' && VALID_PALETTES.has(parsed.palette)
          ? (parsed.palette as MascotPaletteId)
          : DEFAULT_MASCOT_CONFIG.palette,
      customColor:
        typeof parsed.customColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.customColor)
          ? parsed.customColor
          : null,
      spikiness: clamp(parsed.spikiness as number, 0, 1, DEFAULT_MASCOT_CONFIG.spikiness),
      lookAmount: clamp(parsed.lookAmount as number, 0.2, 1, DEFAULT_MASCOT_CONFIG.lookAmount),
      lookSize: clamp(parsed.lookSize as number, 0.5, 2, DEFAULT_MASCOT_CONFIG.lookSize),
    }
  } catch {
    return DEFAULT_MASCOT_CONFIG
  }
}

let currentConfig: MascotConfig = DEFAULT_MASCOT_CONFIG
let hydrated = false
let persistTimer: number | undefined
const listeners = new Set<() => void>()

function ensureHydrated() {
  if (hydrated || typeof window === 'undefined') return
  hydrated = true
  try {
    currentConfig = parseConfig(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    currentConfig = DEFAULT_MASCOT_CONFIG
  }
}

function emit() {
  for (const listener of listeners) listener()
}

export function updateMascotConfig(patch: Partial<MascotConfig>): void {
  ensureHydrated()
  let next: MascotConfig = { ...currentConfig, ...patch }

  // Picking a figure preset updates head & body to match that preset
  if (patch.figure && !patch.head && !patch.body) {
    const preset = getFigureParts(patch.figure)
    next = { ...next, head: preset.head, body: preset.body }
  } else if (patch.head || patch.body) {
    const pair = resolveAllowedPair(next.head, next.body)
    next = { ...next, head: pair.head, body: pair.body }
  }

  currentConfig = next
  emit()
  if (typeof window !== 'undefined') {
    window.clearTimeout(persistTimer)
    persistTimer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(currentConfig))
      } catch {
        // ignore storage errors
      }
    }, 150)
  }
}

export function resetMascotConfig(): void {
  ensureHydrated()
  currentConfig = { ...DEFAULT_MASCOT_CONFIG }
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
  emit()
}

function subscribe(listener: () => void): () => void {
  ensureHydrated()
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      currentConfig = parseConfig(event.newValue)
      emit()
    }
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

function getSnapshot(): MascotConfig {
  ensureHydrated()
  return currentConfig
}

function getServerSnapshot(): MascotConfig {
  return DEFAULT_MASCOT_CONFIG
}

/** Reactive hook returning the user's live mascot customization everywhere in the workspace. */
export function useMascotCustomization() {
  const config = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  return {
    config,
    update: updateMascotConfig,
    reset: resetMascotConfig,
  }
}

function mixHex(hex: string, target: number, amount: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const blend = (c: number) => Math.round(c + (target - c) * amount)
  return `#${[blend(r), blend(g), blend(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/** Returns the 3-stop gradient for the current mascot color theme (or custom hex). */
export function getMascotStops(config: MascotConfig): readonly [string, string, string] {
  if (config.customColor) {
    return [
      config.customColor,
      mixHex(config.customColor, 255, 0.36),
      mixHex(config.customColor, 255, 0.72),
    ]
  }
  const found = MASCOT_PALETTES.find((p) => p.id === config.palette) ?? MASCOT_PALETTES[0]
  return found.stops
}

/** Stable key that changes only when the color palette/custom color changes (for recreating stores). */
export function mascotColourKey(config: MascotConfig): string {
  return config.customColor ? `custom:${config.customColor}` : `preset:${config.palette}`
}

/** Builds the `Colours` object passed to `createIncantly({ colours })`. */
export function buildMascotColours(config: MascotConfig, includeErrorSad = false): Colours {
  const stops = getMascotStops(config)
  return {
    feelings: {
      warm: stops,
      curious: stops,
      playful: stops,
      delighted: stops,
      calm: stops,
      focused: stops,
      sleepy: stops,
      ...(includeErrorSad ? { sad: ['#EF4444', '#F87171', '#FECACA'] } : {}),
    },
  }
}

/** Maps our curated 6 style IDs directly to `Incantly`'s `look` prop. */
export function mascotLookProp(style: MascotStyleId): LookName {
  return style
}
