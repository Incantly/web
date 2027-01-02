export type FigureAiBusyMode = 'edit' | 'sliders' | 'both'

const attachedFiguresByNote = new Map<string, string[]>()

/** Remembers which figureId(s) were attached to the active turn for a note (no prompt regexes). */
export function rememberAttachedFigures(noteId: string, figureIds: string[]) {
  if (!noteId || figureIds.length === 0) return
  attachedFiguresByNote.set(noteId, figureIds)
}

export function getAttachedFigures(noteId: string | undefined): string[] {
  if (!noteId) return []
  return attachedFiguresByNote.get(noteId) ?? []
}

export function clearAttachedFigures(noteId: string | undefined) {
  if (!noteId) return
  attachedFiguresByNote.delete(noteId)
}

/** Maps the backend `draw_figure` tool's real `figureMode` argument to the UI overlay mode. */
export function overlayModeFromTool(figureMode: unknown): 'edit' | 'sliders' {
  return figureMode === 'controls' ? 'sliders' : 'edit'
}
