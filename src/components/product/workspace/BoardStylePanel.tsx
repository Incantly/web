'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { StyleValues } from '@incantly/board'
import type { BoardStyleControls } from '@/hooks/use-board-style'
import type { BoardStylePopover as BoardStylePopoverState } from '@/hooks/use-board-style-popover'
import { BoardToolIcon } from './BoardToolIcon'
import { colorInputValue, opacityOf, type Choice, type StyleSection } from './boardStyleModel'

/** A flat key, as on the toolbar: nothing at rest, a soft tinted square when chosen. 44px on touch screens. */
const flatKey = (chosen: boolean, size = 'h-8 min-w-8') =>
  `grid ${size} shrink-0 place-items-center rounded-lg px-1 text-xs font-medium transition-colors motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:min-w-11 ${chosen ? 'bg-button/15 text-button' : 'text-foreground hover:bg-foreground/[0.06]'}`

const WIDTH_BARS = ['h-px', 'h-[3px]', 'h-1.5']
const FONT_CLASS: Record<StyleValues['font'], string> = { sans: 'font-sans', serif: 'font-serif', mono: 'font-mono', hand: 'font-display italic' }

function Section({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return <div role="group" aria-labelledby={id} className="min-w-0">
    <h3 id={id} className="mb-1 text-[0.68rem] font-medium uppercase tracking-[0.06em] text-subtle">{label}</h3>
    <div className="flex flex-wrap items-center gap-0.5">{children}</div>
  </div>
}

/** A colour dot inside a flat key; `none` is a white dot with a slash. */
function Swatch({ color, label, chosen, onPick }: { color: string; label: string; chosen: boolean; onPick: (fromPointer: boolean) => void }) {
  return <button type="button" aria-pressed={chosen} aria-label={label} title={label} onClick={(event) => onPick(event.detail > 0)} className={flatKey(chosen)}>
    {color === 'none'
      ? <span aria-hidden="true" className="relative block size-5 overflow-hidden rounded-full bg-raised ring-1 ring-foreground/20"><span className="absolute left-1/2 top-[-2px] h-6 w-px -translate-x-1/2 rotate-45 bg-danger" /></span>
      : <span aria-hidden="true" className="block size-5 rounded-full ring-1 ring-foreground/15" style={{ backgroundColor: color }} />}
  </button>
}

/** The "current colour" swatch: shows the colour in use and opens the system picker for any other. Sent once the picker closes. */
function CustomColor({ value, current, chosen, onPick }: { value: string; current: string | null; chosen: boolean; onPick: (color: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick }, [onPick])
  // The input event fires on every drag of the picker; `change` once at the end, so a selection gets one undo step.
  useEffect(() => {
    const element = input.current
    if (!element) return
    const onChange = () => pick.current(element.value)
    element.addEventListener('change', onChange)
    return () => element.removeEventListener('change', onChange)
  }, [])
  // The picker opens on the colour in use.
  useEffect(() => { if (input.current) input.current.value = value }, [value])
  return <label title="Custom colour" className={`${flatKey(chosen)} cursor-pointer focus-within:ring-2 focus-within:ring-button`}>
    <span className="sr-only">Custom colour</span>
    <span aria-hidden="true" className="relative block size-5 rounded-full ring-1 ring-foreground/15" style={current ? { backgroundColor: current } : undefined}>
      {!current ? <span className="absolute inset-0 rounded-full bg-[conic-gradient(var(--ui-danger),var(--ui-feature-visual),var(--ui-button),var(--ui-added),var(--ui-danger))]" /> : null}
      <span className="absolute -bottom-0.5 -right-0.5 grid size-2.5 place-items-center rounded-full bg-raised text-[0.5rem] leading-none text-foreground ring-1 ring-foreground/20">+</span>
    </span>
    <input ref={input} type="color" defaultValue={value} className="sr-only" />
  </label>
}

function Options<V extends string | number | boolean>({ options, icon, render, onPick }: { options: Choice<V>[]; icon?: (value: V) => string; render?: (option: Choice<V>, at: number) => ReactNode; onPick: (value: V, fromPointer: boolean) => void }) {
  return <>{options.map((option, at) => <button key={String(option.value)} type="button" aria-pressed={option.chosen} aria-label={option.label} title={option.label}
    onClick={(event) => onPick(option.value, event.detail > 0)} className={flatKey(option.chosen, render ? 'h-8 min-w-10' : 'h-8 min-w-8')}>
    {render ? render(option, at) : icon ? <BoardToolIcon id={icon(option.value)} className="size-[1.125rem]" /> : option.label}
  </button>)}</>
}

/** Opacity 0–100: drags show at once, the board gets the value when the drag or key press ends (one undo step). */
function Opacity({ percent, onCommit }: { percent: number | null; onCommit: (percent: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const shown = draft ?? percent ?? 100
  const commit = () => { if (draft !== null) { onCommit(draft); setDraft(null) } }
  return <div className="flex w-full items-center gap-2">
    <input type="range" min={0} max={100} step={1} value={shown} aria-label="Opacity" aria-valuetext={percent === null && draft === null ? 'Mixed' : `${shown}%`}
      onChange={(event) => setDraft(Number(event.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit}
      className="h-8 min-w-0 flex-1 cursor-pointer accent-[var(--ui-button)] pointer-coarse:h-11" />
    <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted">{percent === null && draft === null ? '–' : `${shown}%`}</span>
  </div>
}

function SectionBody({ section, style }: { section: StyleSection; style: BoardStyleControls }) {
  switch (section.field) {
    case 'color': return <>
      {section.swatches.map((swatch) => <Swatch key={swatch.value} color={swatch.value} label={swatch.label} chosen={swatch.chosen} onPick={(pointer) => style.set('color', swatch.value, pointer)} />)}
      <CustomColor value={colorInputValue(section.current, style.defaultColor)} current={section.custom ? section.current : null} chosen={section.custom} onPick={(color) => style.set('color', color)} />
    </>
    case 'fill': return <>{section.swatches.map((swatch) => <Swatch key={swatch.value} color={swatch.value} label={swatch.label} chosen={swatch.chosen} onPick={(pointer) => style.set('fill', swatch.value, pointer)} />)}</>
    case 'fillStyle': return <Options options={section.options} icon={(value) => `fill-${value}`} onPick={(value, pointer) => style.set('fillStyle', value, pointer)} />
    case 'size': return <Options options={section.options} onPick={(value, pointer) => style.set('size', value, pointer)}
      render={(_, at) => <span aria-hidden="true" className={`block w-5 rounded-full bg-current ${WIDTH_BARS[at] ?? 'h-1.5'}`} />} />
    case 'pressure': return <Options options={section.options} render={(option) => <span className="px-1.5">{option.label}</span>} onPick={(value, pointer) => style.set('pressure', value, pointer)} />
    case 'opacity': return <Opacity percent={section.percent} onCommit={(percent) => style.set('opacity', opacityOf(percent))} />
    case 'dash': return <Options options={section.options} icon={(value) => `dash-${value}`} onPick={(value, pointer) => style.set('dash', value, pointer)} />
    case 'font': return <Options options={section.options} onPick={(value, pointer) => style.set('font', value, pointer)}
      render={(option) => <span className={`px-0.5 text-[0.8rem] ${FONT_CLASS[option.value]}`}>{option.label}</span>} />
    case 'nib': return <Options options={section.options} icon={(value) => `nib-${value}`} onPick={(value, pointer) => style.set('nib', value, pointer)} />
    case 'eraserMode': return <Options options={section.options} render={(option) => <span className="px-1.5">{option.label}</span>} onPick={(value, pointer) => style.setEraserMode(value, pointer)} />
    case 'eraserSize': return <div className="flex w-full items-center gap-2">
      <input type="range" min={4} max={40} step={1} value={section.radius} aria-label="Eraser size" aria-valuetext={`${section.radius}px`}
        onChange={(event) => style.setEraserSize(Number(event.target.value))}
        className="h-8 min-w-0 flex-1 cursor-pointer accent-[var(--ui-button)] pointer-coarse:h-11" />
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-muted">{section.radius}px</span>
    </div>
  }
}

/**
 * The board's style popover: a glossy card under the toolbar button it belongs to (the chosen tool, or the selection's
 * style button), with a caret pointing at it and the sections the tool or selection has. A bottom sheet on phones.
 */
export function BoardStylePopover({ style, popover }: { style: BoardStyleControls; popover: BoardStylePopoverState }) {
  const { anchor, placement: place, attach, close } = popover
  if (!anchor || !style.visible) return null

  const sheet = place?.sheet === true
  const at = place && !place.sheet ? place : null
  return <section ref={attach} role="dialog" aria-label={style.title} data-board-style-popover=""
    style={at ? { left: at.left, top: at.top } : undefined}
    className={`gloss-panel gloss-pop fixed z-30 flex flex-col p-3 motion-reduce:animate-none ${sheet
      ? 'inset-x-0 bottom-0 max-h-[60svh] overflow-y-auto overscroll-contain rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]'
      : `w-[13.5rem] rounded-2xl pointer-coarse:w-[15.5rem] ${at ? '' : 'invisible left-0 top-0'}`}`}>
    {at ? (
      'arrowX' in at ? (
        <span aria-hidden="true" style={{ left: at.arrowX }} data-side={at.side} className={`gloss-caret absolute size-3 -translate-x-1/2 rotate-45 ${at.side === 'below' ? '-top-1.5' : '-bottom-1.5'}`} />
      ) : (
        <span aria-hidden="true" style={{ top: at.arrowY }} data-side={at.side} className={`gloss-caret absolute size-3 -translate-y-1/2 rotate-45 ${at.side === 'right' ? '-left-1.5' : '-right-1.5'}`} />
      )
    ) : null}
    <div className={`flex flex-col gap-3 ${sheet ? '' : 'max-h-[calc(100svh-2.5rem)] overflow-y-auto overscroll-contain'}`}>
    {sheet ? <div className="flex items-center justify-between">
      <h2 className="text-sm font-medium text-foreground">{style.title}</h2>
      <button type="button" onClick={close} aria-label={`Close ${style.title.toLowerCase()}`} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-foreground/[0.06]"><span aria-hidden="true" className="text-lg leading-none">×</span></button>
    </div> : null}
    {style.sections.map((section) => <Section key={section.field} label={section.label}><SectionBody section={section} style={style} /></Section>)}
    {style.error ? <p role="alert" className="text-xs text-danger">{style.error}</p> : null}
    </div>
  </section>
}
