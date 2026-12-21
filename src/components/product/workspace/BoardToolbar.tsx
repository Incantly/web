'use client'

import { useRef, type ReactNode, type Ref } from 'react'
import type { BoardControls } from '@/hooks/use-board-controls'
import type { BoardStylePopover } from '@/hooks/use-board-style-popover'
import { SELECTION_ANCHOR } from './boardStylePopoverModel'
import { BoardToolIcon } from './BoardToolIcon'
import type { ToolLike } from './boardToolbarModel'
import { ActionMenu } from './ui'

/** One flat key on the glossy bar: just the icon at rest, a soft tinted square while it is the chosen tool. */
export const boardKey = (pressed: boolean, display = 'grid') =>
  `relative ${display} size-11 shrink-0 place-items-center rounded-lg transition-colors motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40 ${pressed ? 'bg-button/15 text-button' : 'text-foreground hover:bg-foreground/[0.06]'}`

/** A tool key. A tool with a style shows a small dot: a second click on it, once chosen, opens its style under it. */
function ToolButton({ tool, controls, popover }: { tool: ToolLike; controls: BoardControls; popover: BoardStylePopover }) {
  const pressed = controls.tool === tool.id
  const styled = popover.styled.has(tool.id)
  // The one-letter shortcut, shown small in the corner (a plain letter only; mod keys stay in the tooltip).
  const key = /^[a-z]$/i.test(controls.keyOf(tool.id) ?? '') ? controls.keyOf(tool.id) : null
  const hint = controls.hint(tool.id, tool.label)
  return <button type="button" aria-pressed={pressed} aria-label={tool.label} data-style-anchor={tool.id}
    aria-haspopup={styled ? 'dialog' : undefined} aria-expanded={styled ? popover.anchor === tool.id : undefined}
    title={styled ? `${hint}. Click again for options` : hint}
    onClick={(event) => popover.clickTool(tool.id, event.detail > 0)} className={boardKey(pressed)}>
    <BoardToolIcon id={tool.id} className="size-5" />
    {styled ? <span aria-hidden="true" className={`absolute right-1 top-1 size-1 rounded-full bg-current ${pressed ? 'opacity-70' : 'opacity-35'}`} /> : null}
    {key ? <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[0.6rem] font-medium uppercase leading-none text-subtle">{key}</span> : null}
  </button>
}

/** While something is selected: the selection's style, in the same popover. */
function SelectionStyleButton({ popover }: { popover: BoardStylePopover }) {
  const open = popover.anchor === SELECTION_ANCHOR
  return <button type="button" aria-label="Selection style" title="Selection style" data-style-anchor={SELECTION_ANCHOR} aria-haspopup="dialog" aria-expanded={open}
    onClick={(event) => popover.toggleSelection(event.detail > 0)} className={boardKey(open)}>
    <BoardToolIcon id="style" className="size-5" />
  </button>
}

const Divider = () => <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-foreground/10" />

/** Every other tool and action of the board, with icons and labels. Picking one runs it. */
function MoreMenu({ controls, close }: { controls: BoardControls; close: () => void }) {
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
          if (entry.kind === 'tool') { close(); controls.setTool(entry.id, true) }
          else if (entry.id === 'image') imageInput.current?.click()
          else controls.runAction(entry.id, entry.mode)
        },
      }))} />
    <input ref={imageInput} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden="true"
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) controls.insertImage(file) }} />
  </>
}

/**
 * The board's tools: the everyday tools (with the selection's style button while something is selected), undo and redo,
 * then "···" for the rest. `trailing` goes after the menu (the collapse button).
 */
export function BoardToolbar({ controls, popover, barRef, trailing, className = '' }: { controls: BoardControls; popover: BoardStylePopover; barRef?: Ref<HTMLDivElement>; trailing?: ReactNode; className?: string }) {
  return <div ref={barRef} role="toolbar" aria-label="Board tools" className={`gloss-panel flex min-w-0 items-center gap-1 rounded-2xl p-1 ${className}`}>
    <div className="-my-1 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain px-0.5 py-1 [scrollbar-width:none]">
      {controls.bar.map((tool) => <ToolButton key={tool.id} tool={tool} controls={controls} popover={popover} />)}
      {controls.picked ? <ToolButton tool={controls.picked} controls={controls} popover={popover} /> : null}
      {popover.selection ? <SelectionStyleButton popover={popover} /> : null}
      <Divider />
      <button type="button" aria-label="Undo" title={controls.hint('undo', 'Undo')} disabled={!controls.canUndo} onClick={(event) => controls.undo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="undo" className="size-5" /></button>
      <button type="button" aria-label="Redo" title={controls.hint('redo', 'Redo')} disabled={!controls.canRedo} onClick={(event) => controls.redo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="redo" className="size-5" /></button>
    </div>
    <Divider />
    <MoreMenu controls={controls} close={popover.close} />
    {trailing}
  </div>
}
