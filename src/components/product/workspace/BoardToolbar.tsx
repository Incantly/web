'use client'

import { useRef } from 'react'
import type { BoardControls } from '@/hooks/use-board-controls'
import { BoardToolIcon } from './BoardToolIcon'
import type { ToolLike } from './boardToolbarModel'
import { ActionMenu } from './ui'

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

/** Every other tool and action of the board, with icons and labels. Picking one runs it. */
function MoreMenu({ controls }: { controls: BoardControls }) {
  const imageInput = useRef<HTMLInputElement>(null)
  const firstAction = controls.overflow.findIndex((entry) => entry.kind === 'action')
  return <>
    <ActionMenu label="More tools" align="left" triggerClassName={boardKey(false)}
      items={controls.overflow.map((entry, at) => ({
        label: entry.label,
        glyph: <BoardToolIcon id={entry.id} className="size-[1.125rem] shrink-0" />,
        section: at === 0 ? 'Tools' : at === firstAction ? 'Insert' : undefined,
        checked: entry.kind === 'tool' && controls.tool === entry.id,
        hint: controls.keyOf(entry.id),
        onSelect: () => {
          if (entry.kind === 'tool') controls.setTool(entry.id, true)
          else if (entry.id === 'image') imageInput.current?.click()
          else controls.runAction(entry.id, entry.mode)
        },
      }))} />
    <input ref={imageInput} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden="true"
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) controls.insertImage(file) }} />
  </>
}

/** The board's tools over the canvas: the everyday tools, undo and redo, then "···" for the rest. */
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
      <Divider />
      <MoreMenu controls={controls} />
    </div>
  </div>
}
