'use client'

import Link from 'next/link'
import { WaitlistButton } from '../WaitlistButton'
import { authClient } from '../../lib/auth-client'
import { signInOpen } from '../../lib/signIn'

const primary = 'gloss-btn gloss-btn--fill inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-[0.625rem] border border-button bg-button px-[0.9rem] py-2.5 text-[0.8125rem] font-medium text-inverse no-underline transition-[background-color,color,transform] duration-[180ms] hover:bg-button-hover focus-visible:bg-button-hover sm:px-[1.15rem]'

/** The header's end: "Open app" once signed in, otherwise Sign in and the waitlist. */
export function HeaderAccount({ layout = 'bar', tone = 'default' }: { layout?: 'bar' | 'menu'; tone?: 'default' | 'hero' }) {
  const open = signInOpen()
  const session = authClient.useSession()
  const primaryClass = layout === 'menu' ? `${primary} w-full` : primary
  const signInTone = tone === 'hero' ? 'text-white/95 hover:text-white' : 'text-foreground'
  if (open && session.data?.user) return <Link href="/notes" className={primaryClass}>Open app</Link>
  return <>
    {open ? (
      <a
        className={
          layout === 'menu'
            ? 'inline-flex min-h-11 w-full items-center justify-center rounded-xl px-3 text-[0.875rem] font-medium text-foreground no-underline transition-colors hover:bg-foreground/[0.06]'
            : `hidden min-h-11 items-center px-2 text-[0.8125rem] font-medium no-underline underline-offset-4 hover:underline focus-visible:underline sm:inline-flex ${signInTone}`
        }
        href="/auth"
      >
        Sign in
      </a>
    ) : null}
    <WaitlistButton className={primaryClass}>Join waitlist</WaitlistButton>
  </>
}
