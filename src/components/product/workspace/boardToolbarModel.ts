/**
 * The board screen's own toolbar and settings, as plain data: which tools sit on the bar, what the "···" menu holds,
 * the paper and page-size choices, the page switcher, and key hints. No SDK import, so it is unit-tested without one.
 */

/** A tool as the SDK lists it (`host.tools`). */
export type ToolLike = { id: string; label: string }

/** The everyday tools, in bar order. Everything else the board has goes into the "···" menu. */
export const BAR_TOOLS = ['select', 'hand', 'pen', 'highlighter', 'eraser', 'rect', 'ellipse', 'arrow', 'text'] as const

/** Tools the board screen never offers (the agent is not wired in yet). */
const HIDDEN_TOOLS = new Set(['ask'])

/** Our labels where the SDK's would read oddly on a button. */
const TOOL_LABELS: Record<string, string> = { select: 'Select', hand: 'Hand', rect: 'Rectangle', sticky: 'Sticky note' }

/** Board actions that are not tools, in menu order. `mode` is the figure card's mode. */
export type BoardActionId = 'image' | 'figure' | 'graph' | 'geometry' | 'scientific' | 'probability' | 'space' | 'fix'
export const OVERFLOW_ACTIONS: readonly { id: BoardActionId; label: string; mode?: string }[] = [
  { id: 'image', label: 'Image' },
  { id: 'figure', label: 'Figure' },
  { id: 'graph', label: 'Graph', mode: 'graphing' },
  { id: 'geometry', label: 'Geometry', mode: 'geometry' },
  { id: 'scientific', label: 'Calculator', mode: 'scientific' },
  { id: 'probability', label: 'Probability', mode: 'probability' },
  { id: 'space', label: '3D', mode: 'graphing3d' },
  { id: 'fix', label: 'Fix shape' },
]

export type OverflowEntry = { kind: 'tool'; id: string; label: string } | { kind: 'action'; id: BoardActionId; label: string; mode?: string }

export const toolLabel = (tool: ToolLike): string => TOOL_LABELS[tool.id] ?? tool.label

/**
 * Splits the board's tools: the bar keeps `BAR_TOOLS` it has (in that order); the menu lists the rest, then the actions.
 * `active` is the chosen tool: when it came from the menu it is shown on the bar too, so the bar always shows it.
 */
export function splitToolbar(tools: readonly ToolLike[], active: string): { bar: ToolLike[]; picked: ToolLike | null; overflow: OverflowEntry[] } {
  const usable = tools.filter((tool) => !HIDDEN_TOOLS.has(tool.id)).map((tool) => ({ id: tool.id, label: toolLabel(tool) }))
  const onBar = new Set<string>(BAR_TOOLS)
  const bar = BAR_TOOLS.map((id) => usable.find((tool) => tool.id === id)).filter((tool): tool is ToolLike => tool !== undefined)
  const rest = usable.filter((tool) => !onBar.has(tool.id))
  const picked = rest.find((tool) => tool.id === active) ?? null
  const overflow: OverflowEntry[] = [
    ...rest.map((tool) => ({ kind: 'tool' as const, id: tool.id, label: tool.label })),
    ...OVERFLOW_ACTIONS.map((action) => ({ kind: 'action' as const, ...action })),
  ]
  return { bar, picked, overflow }
}

/** The SDK's paper names, in menu order, with ours. */
export const PAPERS = [
  { id: 'none', label: 'Plain' },
  { id: 'lines', label: 'Lines' },
  { id: 'grid', label: 'Grid' },
  { id: 'dots', label: 'Dots' },
] as const
export type PaperId = (typeof PAPERS)[number]['id']

export const PAGE_SIZES = [
  { id: 'infinite', label: 'Endless' },
  { id: 'a4', label: 'A4 sheets' },
  { id: 'letter', label: 'Letter sheets' },
] as const
export type PageSizeId = (typeof PAGE_SIZES)[number]['id']

/** The zoom actions of the SDK's key map, in menu order. */
export const ZOOM_ACTIONS = [
  { id: 'zoomIn', label: 'Zoom in' },
  { id: 'zoomOut', label: 'Zoom out' },
  { id: 'zoom100', label: 'Zoom to 100%' },
  { id: 'zoomFit', label: 'Zoom to fit' },
  { id: 'zoomSelection', label: 'Zoom to selection' },
] as const
export type ZoomAction = (typeof ZOOM_ACTIONS)[number]['id']

/** Where the notebook is in its pages, for the small switcher. */
export type PageSwitch = { index: number; count: number; name: string; canPrev: boolean; canNext: boolean }

export function pageSwitch(pages: readonly { id: string; name: string }[], current: string | null): PageSwitch {
  const index = Math.max(0, pages.findIndex((page) => page.id === current))
  const page = pages[index]
  return { index, count: pages.length, name: page?.name || `Page ${index + 1}`, canPrev: index > 0, canNext: index < pages.length - 1 }
}

/** A key press as the SDK's tool host takes it (`host.key`). */
export type KeyPress = { key: string; down: boolean; shift: boolean; alt: boolean; mod: boolean; repeat: boolean }

/** Splits a key-map string (`mod+shift+z`, `mod++`, `shift+0`) into its modifiers and key. */
function splitKey(text: string): { mods: string[]; key: string } {
  if (text === '+') return { mods: [], key: '+' }
  if (text.endsWith('++')) return { mods: text.slice(0, -2).split('+').filter(Boolean), key: '+' }
  const at = text.lastIndexOf('+')
  return at < 0 ? { mods: [], key: text } : { mods: text.slice(0, at).split('+'), key: text.slice(at + 1) }
}

/** The key press a key-map string stands for, so an action is run through the board's own key map. */
export function keyPressOf(text: string): KeyPress {
  const { mods, key } = splitKey(text)
  return { key, down: true, repeat: false, mod: mods.includes('mod'), shift: mods.includes('shift'), alt: mods.includes('alt') }
}

/** A key-map string in words: `mod+shift+z` is `⌘⇧Z` on a Mac and `Ctrl+Shift+Z` elsewhere. */
export function describeKey(text: string, mac: boolean): string {
  const { mods, key } = splitKey(text)
  const name = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1)
  const words = mods.map((mod) => (mod === 'mod' ? (mac ? '⌘' : 'Ctrl') : mod === 'shift' ? (mac ? '⇧' : 'Shift') : mac ? '⌥' : 'Alt'))
  return mac ? `${words.join('')}${name}` : [...words, name].join('+')
}

/** A button's tooltip: the label, with its first key when it has one. */
export function withKey(label: string, keys: readonly string[], mac: boolean): string {
  return keys[0] ? `${label} (${describeKey(keys[0], mac)})` : label
}

/** A file name for the board's download. */
export function boardFileName(title: string): string {
  const base = title.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80)
  return `${base || 'board'}.incantly-board`
}
