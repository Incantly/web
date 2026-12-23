import type { Board, ToolDef, ToolStyles } from '@incantly/board'

export type EraserStyle = ToolStyles['eraser']

const eraserStyles = new WeakMap<Board, EraserStyle>()

/**
 * Wraps the SDK's built-in `eraserTool` so we capture the board's live `ctx.styles.eraser`
 * reference when `createBoard` initializes its `ToolHost`.
 */
export function wrapEraserTool(base: ToolDef): {
  tool: ToolDef
  getEraserStyle: () => EraserStyle | null
} {
  let captured: EraserStyle | null = null
  const tool: ToolDef = {
    ...base,
    create(ctx) {
      captured = ctx.styles.eraser
      return base.create(ctx)
    },
  }
  return { tool, getEraserStyle: () => captured }
}

export function registerBoardEraserStyle(board: Board, eraser: EraserStyle | null): void {
  if (eraser) eraserStyles.set(board, eraser)
}

export function getBoardEraserStyle(board: Board | null): EraserStyle | null {
  return board ? (eraserStyles.get(board) ?? null) : null
}
