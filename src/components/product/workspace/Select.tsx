'use client'

import { Children, isValidElement, type ChangeEvent, type ReactElement, type ReactNode } from 'react'
import { AppIcon } from '../AppIcon'
import { useSelectMenu, type SelectOption } from '@/hooks/use-select-menu'

type OptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode }

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

/** Reads `<option>` children (inside fragments and arrays too) as plain options. */
function optionsOf(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === 'option') {
      const props = (child as ReactElement<OptionProps>).props
      const label = textOf(props.children)
      out.push({ value: props.value === undefined ? label : String(props.value), label, disabled: props.disabled })
    } else {
      out.push(...optionsOf((child.props as { children?: ReactNode }).children))
    }
  })
  return out
}

type SelectProps = {
  value: string | number | undefined
  title?: string
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void
  children: ReactNode
  disabled?: boolean
  className?: string
  /** When set, renders a compact icon-only trigger instead of the selected option's text label. */
  iconOnly?: ReactNode
  id?: string
  'aria-label'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-describedby'?: string
}

/**
 * The app's dropdown: a drop-in for `<select>` (same `<option>` children and `onChange` reading
 * `event.target.value`), drawn as the glossy menu used for "New note ▾" instead of the system list.
 */
export function Select({ value, onChange, children, disabled, className = '', iconOnly, id, ...aria }: SelectProps) {
  const options = optionsOf(children)
  const current = value === undefined ? '' : String(value)
  const menu = useSelectMenu({
    options,
    value: current,
    disabled,
    onPick: (next) => {
      if (next === current) return
      const target = { value: next } as HTMLSelectElement
      onChange?.({ target, currentTarget: target } as ChangeEvent<HTMLSelectElement>)
    },
  })
  const selected = options.find((option) => option.value === current)
  const { triggerRef, listRef } = menu
  return <>
    <button ref={triggerRef} id={id} type="button" disabled={disabled} onClick={menu.toggle} onKeyDown={menu.onKeyDown}
      role="combobox" aria-haspopup="listbox" aria-expanded={menu.open} aria-controls={menu.listId}
      aria-activedescendant={menu.open && menu.active >= 0 ? `${menu.listId}-${menu.active}` : undefined} {...aria}
      className={iconOnly
        ? `${className} inline-flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-40`
        : `${className} inline-flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60`}>
      {iconOnly ? iconOnly : <>
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? ''}</span>
        <AppIcon name="chevron" className={`size-4 shrink-0 text-muted transition-transform ${menu.open ? '-rotate-90' : 'rotate-90'}`} />
      </>}
    </button>
    {menu.open ? <div ref={listRef} id={menu.listId} role="listbox" popover="manual" onKeyDown={menu.onKeyDown}
      style={menu.place ? { position: 'fixed', left: menu.place.left, top: menu.place.top, width: iconOnly ? Math.max(menu.place.width, 144) : Math.max(menu.place.width, 96), translate: menu.place.up ? '0 -100%' : undefined, margin: 0, right: 'auto', bottom: 'auto' } : undefined}
      className="gloss-panel gloss-pop max-h-72 overflow-y-auto overscroll-contain rounded-2xl p-1.5 font-normal text-foreground"
      onPointerDown={(event) => event.preventDefault()}>
      {options.map((option, index) => {
        const isSelected = option.value === current
        return <div key={`${option.value}-${index}`} id={`${menu.listId}-${index}`} role="option" aria-selected={isSelected} aria-disabled={option.disabled || undefined}
          onPointerEnter={() => { if (!option.disabled) menu.setActive(index) }} onClick={() => menu.pick(index)}
          className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-sm transition-colors ${index === menu.active ? 'bg-foreground/[0.07]' : ''} ${option.disabled ? 'cursor-not-allowed opacity-45' : ''} ${isSelected ? 'font-medium' : ''}`}>
          <span className="min-w-0 flex-1 truncate">{option.label}</span>
          {isSelected ? <AppIcon name="check" className="size-4 shrink-0 text-button" /> : null}
        </div>
      })}
    </div> : null}
  </>
}
