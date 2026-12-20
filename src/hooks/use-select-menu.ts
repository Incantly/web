'use client'

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export type SelectOption = { value: string; label: string; disabled?: boolean }

/**
 * Behaviour of the glossy dropdown: open and close, where the list sits (fixed to the trigger, in
 * the top layer so dialogs and scroll boxes never clip it), and keys (arrows, Home/End, Enter,
 * Escape, and a letter to jump).
 */
export function useSelectMenu({ options, value, onPick, disabled }: { options: SelectOption[]; value: string; onPick: (value: string) => void; disabled?: boolean }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [place, setPlace] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)

  const enabled = useCallback((index: number) => index >= 0 && index < options.length && !options[index].disabled, [options])

  const measure = useCallback(() => {
    const box = triggerRef.current?.getBoundingClientRect()
    if (!box) return
    const room = window.innerHeight - box.bottom
    const up = room < 260 && box.top > room
    setPlace({ left: Math.max(8, Math.min(box.left, window.innerWidth - Math.max(box.width, 200) - 8)), top: up ? box.top - 6 : box.bottom + 6, width: Math.max(box.width, 200), up })
  }, [])

  const show = useCallback(() => {
    if (disabled) return
    measure()
    const current = options.findIndex((option) => option.value === value)
    setActive(current >= 0 ? current : options.findIndex((option) => !option.disabled))
    setOpen(true)
  }, [disabled, measure, options, value])

  const hide = useCallback((refocus = true) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }, [])

  const pick = useCallback((index: number) => {
    if (!enabled(index)) return
    onPick(options[index].value)
    hide()
  }, [enabled, hide, onPick, options])

  // The list lives in the top layer; keep it on the trigger while the page scrolls or resizes.
  useEffect(() => {
    const list = listRef.current
    if (!open || !list) return
    if (!list.matches(':popover-open')) list.showPopover?.()
    const onMove = () => measure()
    const onToggle = (event: Event) => { if ((event as ToggleEvent).newState === 'closed') setOpen(false) }
    // A press anywhere outside the trigger and the list closes it.
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!list.contains(target) && !triggerRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    list.addEventListener('toggle', onToggle)
    list.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
      list.removeEventListener('toggle', onToggle)
      if (list.matches(':popover-open')) list.hidePopover?.()
    }
  }, [open, measure])

  const step = useCallback((from: number, delta: number) => {
    for (let i = 1; i <= options.length; i++) {
      const next = (from + delta * i + options.length * 2) % options.length
      if (enabled(next)) return next
    }
    return from
  }, [enabled, options.length])

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return
    const key = event.key
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') { event.preventDefault(); show() }
      return
    }
    // Escape closes only this list: a panel or dialog around it must not close too.
    if (key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); hide() }
    else if (key === 'ArrowDown') { event.preventDefault(); setActive((at) => step(at, 1)) }
    else if (key === 'ArrowUp') { event.preventDefault(); setActive((at) => step(at, -1)) }
    else if (key === 'Home') { event.preventDefault(); setActive(step(-1, 1)) }
    else if (key === 'End') { event.preventDefault(); setActive(step(options.length, -1)) }
    else if (key === 'Enter' || key === ' ') { event.preventDefault(); pick(active) }
    else if (key === 'Tab') hide(false)
    else if (key.length === 1) {
      const letter = key.toLowerCase()
      const found = options.findIndex((option, index) => index > active && !option.disabled && option.label.toLowerCase().startsWith(letter))
      const wrap = found >= 0 ? found : options.findIndex((option) => !option.disabled && option.label.toLowerCase().startsWith(letter))
      if (wrap >= 0) setActive(wrap)
    }
  }, [active, disabled, hide, open, options, pick, show, step])

  return { triggerRef, listRef, listId, open, active, setActive, place, show, hide, pick, onKeyDown, toggle: () => (open ? hide() : show()) }
}
