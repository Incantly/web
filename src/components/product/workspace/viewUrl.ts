import type { WorkspaceView } from './model'

/** Where a URL points: the view, plus the Space a note was opened from (the notes list has no Space field). */
export type UrlState = { view: WorkspaceView; noteSpaceId: string | null }

const PAGES: ReadonlySet<string> = new Set(['notes', 'shared', 'invitations', 'spaces', 'library', 'trash'])

/**
 * Reads the workspace view from a query string, so a refresh or shared link reopens the same page:
 * `?note=<id>` (optionally `&space=<id>`), `?board=<id>`, `?space=<id>`, `?quiz=<id>`, `?deck=<id|new>`, `?artifact=<id|new>`,
 * or `?view=notes|shared|invitations|spaces|library|trash`.
 * Anything else is Home (including the old `?view=search`, now the ⌘K search bar).
 */
export function viewFromSearch(search: string): UrlState {
  const params = new URLSearchParams(search)
  return viewFromParams(params)
}

/** Server-safe counterpart to `viewFromSearch` for Next.js `searchParams`. */
export function viewFromSearchParams(
  raw: Record<string, string | string[] | undefined>,
): UrlState {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(raw)) {
    const first = Array.isArray(value) ? value[0] : value
    if (typeof first === 'string') params.set(key, first)
  }
  return viewFromParams(params)
}

function viewFromParams(params: URLSearchParams): UrlState {
  const note = params.get('note')
  const space = params.get('space')
  const board = params.get('board')
  const quiz = params.get('quiz')
  const deck = params.get('deck')
  const guide = params.get('guide')
  const roadmap = params.get('roadmap')
  const lesson = params.get('lesson')
  const artifact = params.get('artifact')
  if (note) return { view: `note:${note}`, noteSpaceId: space || null }
  if (board) return { view: `board:${board}`, noteSpaceId: null }
  if (quiz) return { view: `quiz:${quiz}`, noteSpaceId: null }
  if (deck) return { view: `deck:${deck}`, noteSpaceId: null }
  if (guide) return { view: `guide:${guide}`, noteSpaceId: null }
  if (roadmap) return { view: `roadmap:${roadmap}`, noteSpaceId: null }
  if (lesson) return { view: `lesson:${lesson}`, noteSpaceId: null }
  if (artifact) return { view: `artifact:${artifact}`, noteSpaceId: null }
  if (space) return { view: `space:${space}`, noteSpaceId: null }
  const page = params.get('view')
  return { view: page && PAGES.has(page) ? (page as WorkspaceView) : 'home', noteSpaceId: null }
}

/** The query string for a view (empty for Home). Inverse of `viewFromSearch`. */
export function searchForView(view: WorkspaceView, noteSpaceId: string | null = null): string {
  const params = new URLSearchParams()
  if (view.startsWith('note:')) {
    params.set('note', view.slice(5))
    if (noteSpaceId) params.set('space', noteSpaceId)
  } else if (view.startsWith('board:')) {
    params.set('board', view.slice(6))
  } else if (view.startsWith('quiz:')) {
    params.set('quiz', view.slice(5))
  } else if (view.startsWith('deck:')) {
    params.set('deck', view.slice(5))
  } else if (view.startsWith('guide:')) {
    params.set('guide', view.slice(6))
  } else if (view.startsWith('roadmap:')) {
    params.set('roadmap', view.slice(8))
  } else if (view.startsWith('lesson:')) {
    params.set('lesson', view.slice(7))
  } else if (view.startsWith('artifact:')) {
    params.set('artifact', view.slice(9))
  } else if (view.startsWith('space:')) {
    params.set('space', view.slice(6))
  } else if (view !== 'home') {
    params.set('view', view)
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}
