import type { Board, ToolDef, ToolStyles } from '@incantly/board'

export type EraserStyle = ToolStyles['eraser']

type EraserBox = {
  get: () => EraserStyle
}

const eraserBoxes = new WeakMap<Board, EraserBox>()

/**
 * Wraps the SDK's built-in `eraserTool` so we capture the board's live `ctx.styles.eraser`
 * lazily when `ToolHost` first activates the eraser tool. Any edits made before `create(ctx)`
 * runs are synced directly onto `ctx.styles.eraser` the moment it initializes.
 */
export function wrapEraserTool(base: ToolDef): {
  tool: ToolDef
  box: EraserBox
} {
  let live: EraserStyle | null = null
  const pending: EraserStyle = { mode: 'whole', radius: 16 }
  const tool: ToolDef = {
    ...base,
    create(ctx) {
      live = ctx.styles.eraser
      live.mode = pending.mode
      live.radius = pending.radius
      return base.create(ctx)
    },
  }
  const box: EraserBox = {
    get: () => live ?? pending,
  }
  return { tool, box }
}

export function registerBoardEraserStyle(board: Board, box: EraserBox): void {
  eraserBoxes.set(board, box)
}

export function getBoardEraserStyle(board: Board | null): EraserStyle | null {
  return board ? (eraserBoxes.get(board)?.get() ?? null) : null
}
