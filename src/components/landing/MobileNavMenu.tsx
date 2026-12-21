'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { HeaderAccount } from './HeaderAccount'

export type NavSection = { readonly label: string; readonly hash: string }

/**
 * Responsive hamburger menu shown below `lg` (< 1024px). Holds all navigation
 * links (Product, How it works, For learners, About, Pricing) plus account
 * actions (Open app / Sign in / Join waitlist) so narrow screens never show a
 * lone link or cramped buttons in the header bar.
 */
export function MobileNavMenu({
  sections,
  home,
  current,
  tone = 'default',
}: {
  sections: readonly NavSection[]
  home: boolean
  current?: 'home' | 'pricing'
  tone?: 'default' | 'hero'
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  const close = () => setOpen(false)

  return (
    <div ref={containerRef} className="relative lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="site-mobile-nav"
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        className={`inline-flex size-11 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-button ${tone === 'hero' ? 'text-white hover:bg-white/15' : 'text-foreground hover:bg-foreground/[0.06]'}`}
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        )}
      </button>

      {open ? (
        <div
          id="site-mobile-nav"
          role="dialog"
          aria-label="Site navigation"
          className="gloss-panel gloss-pop absolute right-0 top-[calc(100%+0.5rem)] z-50 w-64 rounded-2xl p-2"
        >
          <nav className="flex flex-col" aria-label="Mobile navigation">
            {sections.map((section) => (
              <Link
                key={section.hash}
                href={home ? section.hash : `/${section.hash}`}
                onClick={close}
                className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-foreground no-underline transition-colors hover:bg-foreground/[0.06] hover:text-button"
              >
                {section.label}
              </Link>
            ))}
            <Link
              href="/pricing"
              onClick={close}
              aria-current={current === 'pricing' ? 'page' : undefined}
              className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-foreground no-underline transition-colors hover:bg-foreground/[0.06] hover:text-button aria-[current=page]:text-button"
            >
              Pricing
            </Link>
          </nav>

          <div className="my-2 h-px bg-foreground/10" />

          <div className="flex flex-col gap-2 px-1 pb-1" onClick={close}>
            <HeaderAccount layout="menu" />
          </div>
        </div>
      ) : null}
    </div>
  )
}
