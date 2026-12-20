'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { FOLDER, FOLDER_SCALE } from '@/components/product/workspace/glassArtModel'

/** Writes the pointer position (-1..1 on each axis) into --gf-px / --gf-py, once per frame. Touch is ignored. */
export function usePointerTilt<T extends HTMLElement>(ref: RefObject<T | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let frame = 0, x = 0, y = 0
    const write = () => {
      frame = 0
      el.style.setProperty('--gf-px', x.toFixed(3))
      el.style.setProperty('--gf-py', y.toFixed(3))
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const box = el.getBoundingClientRect()
      x = ((event.clientX - box.left) / box.width) * 2 - 1
      y = ((event.clientY - box.top) / box.height) * 2 - 1
      if (!frame) frame = requestAnimationFrame(write)
    }
    const leave = () => {
      x = 0
      y = 0
      if (!frame) frame = requestAnimationFrame(write)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(frame)
    }
  }, [ref])
}

/**
 * A glass folder's behaviour: open and closed, the ··· menu, the entrance when it scrolls into view,
 * the pointer tilt, and the scale that fits the 340px stage into the width it is given (at most 80%).
 */
export function useGlassFolder({ appearDelay = 0 }: { appearDelay?: number } = {}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const filesRef = useRef<HTMLDivElement>(null)
  const hitRef = useRef<HTMLButtonElement>(null)
  const keyRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [entered, setEntered] = useState(false)
  const [scale, setScale] = useState(FOLDER_SCALE)

  usePointerTilt(rootRef)

  // Fit the stage to the width the layout gives the folder (max 340px).
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(FOLDER_SCALE, entry.contentRect.width / FOLDER.width) || FOLDER_SCALE))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The folder assembles itself the first time a quarter of it is on screen.
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEntered(true)
      return
    }
    let timer = 0
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      timer = window.setTimeout(() => setEntered(true), appearDelay)
    }, { threshold: 0.25 })
    observer.observe(el)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [appearDelay])

  // Closed sheets are out of the tab order.
  useEffect(() => { filesRef.current?.toggleAttribute('inert', !open) }, [open])

  // Escape closes the menu first, then the folder; a press outside closes them too.
  useEffect(() => {
    if (!open && !menuOpen) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (menuOpen) {
        setMenuOpen(false)
        keyRef.current?.focus()
      } else {
        setOpen(false)
        hitRef.current?.focus()
      }
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuOpen && !menuRef.current?.contains(target) && !keyRef.current?.contains(target)) setMenuOpen(false)
      if (open && !menuOpen && !rootRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, menuOpen])

  // Opening the menu moves focus to its first item.
  useEffect(() => {
    if (menuOpen) menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
  }, [menuOpen])

  const toggle = useCallback(() => {
    setMenuOpen(false)
    setOpen((current) => !current)
  }, [])

  const toggleMenu = useCallback(() => setMenuOpen((current) => !current), [])

  const choose = useCallback((action?: () => void) => {
    setMenuOpen(false)
    keyRef.current?.focus()
    action?.()
  }, [])

  const onMenuKey = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])
    const at = items.indexOf(document.activeElement as HTMLElement)
    const go = (index: number) => {
      event.preventDefault()
      items[(index + items.length) % items.length]?.focus()
    }
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(items.length - 1)
    else if (event.key === 'Tab') setMenuOpen(false)
  }, [])

  return { rootRef, filesRef, hitRef, keyRef, menuRef, open, toggle, menuOpen, toggleMenu, choose, onMenuKey, entered, scale }
}
