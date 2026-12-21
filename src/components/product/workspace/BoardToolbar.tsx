'use client'

import { useRef } from 'react'
import type { BoardControls } from '@/hooks/use-board-controls'
import { BoardToolIcon } from './BoardToolIcon'
import type { ToolLike } from './boardToolbarModel'
import { ActionMenu } from './ui'

/** One flat key on the glossy bar: just the icon at rest, a soft tinted square while it is the chosen tool. */
export const boardKey = (pressed: boolean, display = 'grid') =>
  `relative ${display} size-11 shrink-0 place-items-center rounded-lg transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40 ${pressed ? 'bg-button/15 text-button' : 'text-foreground hover:bg-foreground/[0.06]'}`

function ToolButton({ tool, controls }: { tool: ToolLike; controls: BoardControls }) {
  const pressed = controls.tool === tool.id
  // The one-letter shortcut, shown small in the corner (a plain letter only; mod keys stay in the tooltip).
  const key = /^[a-z]$/i.test(controls.keyOf(tool.id) ?? '') ? controls.keyOf(tool.id) : null
  return <button type="button" aria-pressed={pressed} aria-label={tool.label} title={controls.hint(tool.id, tool.label)}
    onClick={(event) => controls.setTool(tool.id, event.detail > 0)} className={boardKey(pressed)}>
    <BoardToolIcon id={tool.id} className="size-5" />
    {key ? <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[0.6rem] font-medium uppercase leading-none text-subtle">{key}</span> : null}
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
  if (!controls.ready) return <div aria-hidden="true" className="h-[4.25rem] shrink-0" />
  // Over the board's layers (z-10) and under the top bar (z-20), whose menus open over this row.
  return <div className="relative z-10 flex shrink-0 items-center gap-2 px-2 py-2 sm:px-3">
    <div role="toolbar" aria-label="Board tools" className="gloss-panel flex min-w-0 items-center gap-1 rounded-2xl p-1 sm:mx-auto">
      <div className="-my-1 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain px-0.5 py-1 [scrollbar-width:none]">
        {controls.bar.map((tool) => <ToolButton key={tool.id} tool={tool} controls={controls} />)}
        {controls.picked ? <ToolButton tool={controls.picked} controls={controls} /> : null}
        <Divider />
        <button type="button" aria-label="Undo" title={controls.hint('undo', 'Undo')} disabled={!controls.canUndo} onClick={(event) => controls.undo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="undo" className="size-5" /></button>
        <button type="button" aria-label="Redo" title={controls.hint('redo', 'Redo')} disabled={!controls.canRedo} onClick={(event) => controls.redo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="redo" className="size-5" /></button>
      </div>
      <Divider />
      <MoreMenu controls={controls} />
    </div>
  </div>
}
