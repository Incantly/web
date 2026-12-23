'use client'

import { useRef, type CSSProperties, type KeyboardEventHandler, type ReactNode, type Ref } from 'react'
import type { Board } from '@incantly/board'
import type { BoardControls } from '@/hooks/use-board-controls'
import type { BoardStyleControls } from '@/hooks/use-board-style'
import { useBoardDock } from '@/hooks/use-board-dock'
import { useBoardStylePopover, type BoardStylePopover } from '@/hooks/use-board-style-popover'
import { BoardStylePopover as StylePopover } from './BoardStylePanel'
import { SELECTION_ANCHOR } from './boardStylePopoverModel'
import { BoardToolIcon } from './BoardToolIcon'
import type { DockOrientation } from './boardDockModel'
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

const Divider = ({ vertical = false }: { vertical?: boolean }) => (
  <span
    aria-hidden="true"
    className={vertical ? 'my-0.5 h-px w-6 shrink-0 bg-foreground/10' : 'mx-0.5 h-6 w-px shrink-0 bg-foreground/10'}
  />
)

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
export function BoardToolbar({ controls, popover, barRef, trailing, orientation = 'horizontal', className = '', style, onKeyDown }: { controls: BoardControls; popover: BoardStylePopover; barRef?: Ref<HTMLDivElement>; trailing?: ReactNode; orientation?: DockOrientation; className?: string; style?: CSSProperties; onKeyDown?: KeyboardEventHandler<HTMLDivElement> }) {
  const vertical = orientation === 'vertical'
  return <div ref={barRef} style={style} onKeyDown={onKeyDown} role="toolbar" aria-label="Board tools" aria-orientation={orientation} className={`gloss-panel flex min-w-0 items-center gap-1 rounded-2xl p-1 ${vertical ? 'flex-col min-h-0' : ''} ${className}`}>
    <div className={vertical
      ? '-mx-1 flex min-h-0 flex-col items-center gap-1 overflow-y-auto overscroll-y-contain px-1 py-0.5 [scrollbar-width:none]'
      : '-my-1 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain px-0.5 py-1 [scrollbar-width:none]'}>
      {controls.bar.map((tool) => <ToolButton key={tool.id} tool={tool} controls={controls} popover={popover} />)}
      {controls.picked ? <ToolButton tool={controls.picked} controls={controls} popover={popover} /> : null}
      {popover.selection ? <SelectionStyleButton popover={popover} /> : null}
      <Divider vertical={vertical} />
      <button type="button" aria-label="Undo" title={controls.hint('undo', 'Undo')} disabled={!controls.canUndo} onClick={(event) => controls.undo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="undo" className="size-5" /></button>
      <button type="button" aria-label="Redo" title={controls.hint('redo', 'Redo')} disabled={!controls.canRedo} onClick={(event) => controls.redo(event.detail > 0)} className={boardKey(false)}><BoardToolIcon id="redo" className="size-5" /></button>
    </div>
    <Divider vertical={vertical} />
    <MoreMenu controls={controls} close={popover.close} />
    {trailing}
  </div>
}

/**
 * The toolbar over the board with its dock: the toolbar (in its row at the top, or where it was opened from the box), the
 * box it folds into, and the style popover under its tools. The layer covers the board but lets presses through to it.
 */
export function BoardToolbarDock({ kind, board, controls, style }: { kind: string; board: Board | null; controls: BoardControls; style: BoardStyleControls }) {
  const layer = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const boxButton = useRef<HTMLButtonElement>(null)
  const dock = useBoardDock(kind, layer, bar, boxButton)
  const place = dock.place
  const toolIds = [...controls.bar, ...(controls.picked ? [controls.picked] : [])].map((tool) => tool.id)
  const popover = useBoardStylePopover(board, controls.tool, style.target, toolIds, controls.setTool, layer, place.kind === 'at' ? `${dock.phase}:${place.left},${place.top}` : dock.phase, dock.orientation)
  const collapse = (fromKey: boolean) => { popover.close(); dock.collapse(fromKey) }
  const toolName = [...controls.bar, ...(controls.picked ? [controls.picked] : [])].find((tool) => tool.id === controls.tool)?.label ?? 'Board'
  const vertical = dock.orientation === 'vertical'
  const trailing = <><Divider vertical={vertical} /><button type="button" aria-label="Collapse toolbar" title="Collapse toolbar (Esc)" onClick={(event) => collapse(event.detail === 0)} className={boardKey(false)}><BoardToolIcon id="collapse" className="size-5" /></button></>
  // The fold compresses the bar along its main axis toward the box.
  const motion =
    dock.motion === 'grow'
      ? 'dock-grow'
      : dock.motion === 'shrink'
        ? vertical
          ? `dock-fold-v dock-fold--${dock.foldSide}`
          : `dock-fold dock-fold--${dock.foldSide}`
        : ''
  const onKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => { if (event.key === 'Escape' && popover.anchor) return; dock.onToolbarKeyDown(event) }

  const isShrinking = dock.motion === 'shrink'
  // Keep a single BoardToolbar element across `top` and `at` so collapsing never remounts or glitches.
  // While shrinking, anchor by the bar's midpoint so both opposite sides compress symmetrically into the centre box.
  const barStyle: CSSProperties | undefined =
    place.kind === 'at'
      ? {
          ...(isShrinking && !vertical && place.width
            ? {
                left: place.left + place.width / 2,
                transform: 'translateX(-50%)',
              }
            : { left: place.left }),
          ...(isShrinking && vertical && place.height
            ? {
                top: place.top + place.height / 2,
                transform: 'translateY(-50%)',
              }
            : { top: place.top }),
          ...(vertical
            ? place.width
              ? { width: place.width }
              : {}
            : place.height
              ? { height: place.height }
              : {}),
          ...(isShrinking && !vertical && place.width
            ? ({
                '--dock-w': `${place.width}px`,
                '--dock-mid': `${Math.round(48 + (place.width - 48) * 0.58)}px`,
              } as CSSProperties)
            : {}),
          ...(isShrinking && vertical && place.height
            ? ({
                '--dock-h': `${place.height}px`,
                '--dock-mid-h': `${Math.round(48 + (place.height - 48) * 0.58)}px`,
              } as CSSProperties)
            : {}),
          transformOrigin: `${place.origin.x}px ${place.origin.y}px`,
        }
      : undefined
  const barPosition =
    place.kind === 'top'
      ? 'left-2 top-2 max-w-[calc(100%-1rem)] sm:left-1/2 sm:-translate-x-1/2'
      : vertical
        ? isShrinking
          ? 'justify-center max-h-[calc(100%-1rem)]'
          : 'max-h-[calc(100%-1rem)]'
        : isShrinking
          ? 'justify-center max-w-[calc(100%-1rem)]'
          : 'max-w-[calc(100%-1rem)]'

  // Over the board's layers and bottom-left pages rail (z-10), under the top bar (z-20).
  return <>
    <div ref={layer} className="pointer-events-none absolute inset-0 z-[15]">
      {dock.phase === 'closed' ? null : (
        <BoardToolbar
          controls={controls}
          popover={popover}
          barRef={bar}
          trailing={trailing}
          orientation={dock.orientation}
          onKeyDown={onKeyDown}
          style={barStyle}
          className={`pointer-events-auto absolute ${barPosition} ${motion}`}
        />
      )}
      {dock.box ? <button ref={boxButton} type="button" aria-label={`Open board tools (${toolName})`} title="Open the toolbar. Drag, or use the arrow keys, to move it"
        style={{ left: dock.box.x, top: dock.box.y, color: style.color ?? undefined }} {...dock.boxHandlers}
        className={`gloss-panel dock-box dock-land pointer-events-auto absolute grid size-12 touch-none select-none place-items-center rounded-2xl ${style.color ? '' : 'text-foreground'} ${dock.dragging ? 'cursor-grabbing' : 'cursor-grab transition-[left,top] duration-200 ease-out motion-reduce:transition-none'}`}>
        <BoardToolIcon id={controls.tool} className="size-6" />
      </button> : null}
    </div>
    <StylePopover style={style} popover={popover} />
  </>
}
