'use client'

import type { BoardControls } from '@/hooks/use-board-controls'
import { BoardToolIcon } from './BoardToolIcon'
import type { ToolLike } from './boardToolbarModel'

/** One glossy key: lit glass at rest, the dark ink key while it is the chosen tool. */
export const boardKey = (pressed: boolean) =>
  `gloss-btn ${pressed ? 'gloss-btn--ink' : 'gloss-btn--light text-foreground'} grid size-11 shrink-0 place-items-center rounded-xl disabled:cursor-not-allowed disabled:opacity-45`

function ToolButton({ tool, controls }: { tool: ToolLike; controls: BoardControls }) {
  const pressed = controls.tool === tool.id
  return <button type="button" aria-pressed={pressed} aria-label={tool.label} title={controls.hint(tool.id, tool.label)}
    onClick={(event) => controls.setTool(tool.id, event.detail > 0)} className={boardKey(pressed)}>
    <BoardToolIcon id={tool.id} className="size-5" />
  </button>
}

const Divider = () => <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-foreground/10" />

/** The board's tools over the canvas: the everyday tools, then undo and redo. */
export function BoardToolbar({ controls }: { controls: BoardControls }) {
  if (!controls.ready) return <div aria-hidden="true" className="h-[3.75rem] shrink-0" />
  return <div className="flex shrink-0 items-center gap-2 px-2 py-2 sm:px-3">
    <div role="toolbar" aria-label="Board tools" className="gloss-panel flex min-w-0 items-center gap-1 rounded-2xl p-1 sm:mx-auto">
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        {controls.bar.map((tool) => <ToolButton key={tool.id} tool={tool} controls={controls} />)}
        {controls.picked ? <ToolButton tool={controls.picked} controls={controls} /> : null}
        <Divider />
        <button type="button" aria-label="Undo" title={controls.hint('undo', 'Undo')} disabled={!controls.canUndo} onClick={controls.undo} className={boardKey(false)}><BoardToolIcon id="undo" className="size-5" /></button>
        <button type="button" aria-label="Redo" title={controls.hint('redo', 'Redo')} disabled={!controls.canRedo} onClick={controls.redo} className={boardKey(false)}><BoardToolIcon id="redo" className="size-5" /></button>
      </div>
    </div>
  </div>
}
