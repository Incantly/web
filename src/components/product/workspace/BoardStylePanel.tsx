'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { StyleValues } from '@incantly/board'
import type { BoardStyleControls } from '@/hooks/use-board-style'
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
  }
}

/**
 * The board's style panel: a glossy card on the right of the board with the sections the chosen tool or selection has.
 * On narrow screens it folds into a round button that opens it.
 */
export function BoardStylePanel({ style }: { style: BoardStyleControls }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  if (!style.visible) return null
  return <div className="pointer-events-none flex max-h-full min-h-0 flex-col items-end gap-2 [&>*]:pointer-events-auto">
    <button type="button" aria-expanded={open} aria-controls={panelId} aria-label={open ? `Hide ${style.title.toLowerCase()}` : style.title} title={style.title}
      onClick={() => setOpen((value) => !value)} className={`gloss-panel grid size-11 shrink-0 place-items-center rounded-full sm:hidden ${open ? 'text-button' : 'text-foreground'}`}>
      <BoardToolIcon id="style" className="size-5" />
    </button>
    <section id={panelId} aria-label={style.title}
      className={`${open ? 'flex' : 'hidden'} gloss-panel min-h-0 w-[12.5rem] max-w-[calc(100vw-5rem)] flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl p-3 [scrollbar-width:thin] sm:flex pointer-coarse:w-[15.5rem]`}>
      {style.sections.map((section) => <Section key={section.field} label={section.label}><SectionBody section={section} style={style} /></Section>)}
      {style.error ? <p role="alert" className="text-xs text-danger">{style.error}</p> : null}
    </section>
  </div>
}
