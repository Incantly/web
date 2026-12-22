import Image from 'next/image'
import Link from 'next/link'
import { HeaderAccount } from './HeaderAccount'
import { MobileNavMenu } from './MobileNavMenu'

const navItems = [
  { label: 'Product', href: '#product', hash: true },
  { label: 'How it works', href: '#how-it-works', hash: true },
  { label: 'Pricing', href: '/pricing', hash: false },
  { label: 'About', href: '#about', hash: true },
] as const

const navLinkDefault = 'text-foreground no-underline underline-offset-4 transition-[background-color,color,transform] duration-[180ms] hover:text-button hover:underline hover:decoration-button hover:decoration-wavy focus-visible:text-button focus-visible:underline focus-visible:decoration-button focus-visible:decoration-wavy aria-[current=page]:text-button aria-[current=page]:underline aria-[current=page]:decoration-button aria-[current=page]:decoration-wavy'
const navLinkHero = 'text-white/95 no-underline underline-offset-4 drop-shadow-[0_1px_8px_rgba(15,35,66,0.25)] transition-[background-color,color,transform] duration-[180ms] hover:text-white hover:underline hover:decoration-white hover:decoration-wavy focus-visible:text-white focus-visible:underline focus-visible:decoration-white focus-visible:decoration-wavy aria-[current=page]:text-white aria-[current=page]:underline aria-[current=page]:decoration-white aria-[current=page]:decoration-wavy'

/**
 * The marketing header shared by the landing, pricing and legal pages, so they line up exactly.
 * On the landing page the section links scroll in place; elsewhere they lead back to it.
 */
export function SiteHeader({ current, tone = 'default' }: { current?: 'home' | 'pricing'; tone?: 'default' | 'hero' }) {
  const home = current === 'home'
  const overHero = tone === 'hero'
  const navLinkClass = overHero ? navLinkHero : navLinkDefault
  return (
    <header className={`flex min-h-[4.75rem] items-center justify-between gap-2 px-[clamp(1rem,4vw,5.5rem)] pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:gap-4 ${overHero ? 'bg-transparent' : 'bg-canvas'}`}>
      <Link className={`flex min-h-11 flex-none items-center gap-2 whitespace-nowrap font-display text-[clamp(1.45rem,2vw,1.8rem)] tracking-[-0.055em] no-underline ${overHero ? 'text-white drop-shadow-[0_1px_10px_rgba(15,35,66,0.25)]' : 'text-foreground'}`} href={home ? '#top' : '/'} aria-label="Incantly home">
        {overHero ? (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="-1 22 26 36"
            className="h-[1.75rem] w-auto drop-shadow-[0_1px_6px_rgba(15,35,66,0.22)]"
            aria-hidden="true"
          >
            <path
              d="m23.35 29.14v16.41c0 1.32-0.64 2.47-1.77 3.13l-11.94 7.22v-15.39c0-1.31 0.64-2.46 1.77-3.26 1.99-1.43 4.73-3.04 7.41-4.7 2.67-1.65 4.31-3.22 4.33-4.32 0.13 0.31 0.2 0.6 0.2 0.91z"
              fill="#2B62D9"
              stroke="#FFFFFF"
              strokeWidth="1.35"
              strokeLinejoin="round"
              paintOrder="stroke fill"
            />
            <path d="m5.92 52.89c-0.23 0-0.41-0.18-0.41-0.41v-14.09c0-1.3 0.62-2.47 1.79-3.34 1.48-1.09 3.41-2.02 5.45-3.01 2.98-1.45 5.86-3 7.5-4.94 0.14-0.17 0.4-0.19 0.56-0.05s0.17 0.41 0.03 0.61c-1.73 2.09-4.74 3.7-7.76 5.18-2 0.98-3.89 1.9-5.32 2.94-0.96 0.71-1.44 1.6-1.44 2.62v14.09c0.01 0.22-0.17 0.4-0.4 0.4z" fill="#1C1C1B" />
            <path d="m3.99 50.81c-0.05 0-0.1-0.01-0.15-0.03l-1.88-0.69c-0.66-0.23-1.01-0.78-1.01-1.47v-11.79c0-1.31 0.62-2.55 1.79-3.45 1.98-1.51 4.69-2.64 7.55-3.83 3.44-1.43 6.76-3.13 8.7-5.25 0.14-0.17 0.37-0.16 0.53-0.01 0.17 0.15 0.12 0.46-0.06 0.68-2.01 2.2-5.35 3.86-8.86 5.35-2.8 1.18-5.46 2.32-7.37 3.76-0.98 0.76-1.45 1.69-1.45 2.76v11.63c0 0.43 0.16 0.69 0.57 0.84l1.78 0.67c0.23 0.09 0.34 0.29 0.28 0.51-0.06 0.2-0.23 0.32-0.42 0.32z" fill="#1C1C1B" />
          </svg>
        ) : (
          <Image src="/incantly-logo.svg" alt="" width={24} height={33} className="h-[1.75rem] w-auto" aria-hidden="true" />
        )}
        incantly
      </Link>

      <nav className="hidden items-center gap-[clamp(1.5rem,2.8vw,2.5rem)] text-[0.875rem] lg:flex" aria-label="Primary navigation">
        {navItems.map((item) => {
          const href = item.hash ? (home ? item.href : `/${item.href}`) : item.href
          const isCurrent = !item.hash && current === 'pricing'
          return (
            <Link
              key={item.href}
              className={`inline-flex min-h-11 items-center ${navLinkClass}`}
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="flex flex-none items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-2 sm:gap-3 lg:flex">
          <HeaderAccount tone={tone} />
        </div>
        <MobileNavMenu items={navItems} home={home} current={current} tone={tone} />
      </div>
    </header>
  )
}
