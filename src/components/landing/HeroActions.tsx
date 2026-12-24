'use client'

import Link from 'next/link'
import { WaitlistButton } from '../WaitlistButton'
import { authClient } from '../../lib/auth-client'
import { signInOpen } from '../../lib/signIn'

const primary = 'gloss-btn gloss-btn--fill inline-flex min-h-12 min-w-[10.25rem] items-center justify-center rounded-[0.5625rem] bg-button px-5 text-[0.875rem] font-semibold text-inverse no-underline transition-[background-color,color,transform] duration-[180ms] hover:-translate-y-0.5 hover:bg-button-hover focus-visible:-translate-y-0.5 focus-visible:bg-button-hover'

/** The hero's actions: "Open app" once signed in, otherwise the waitlist and sign-in buttons. */
export function HeroActions() {
  const open = signInOpen()
  const session = authClient.useSession()
  if (open && session.data?.user) {
    return (
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link href="/notes" className={primary}>Open app</Link>
      </div>
    )
  }
  return (
    <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
      <WaitlistButton className={primary}>Join waitlist</WaitlistButton>
      {open ? (
        <a
          href="/auth"
          className="gloss-btn gloss-btn--light inline-flex min-h-12 min-w-[8.25rem] items-center justify-center rounded-[0.5625rem] px-5 text-[0.875rem] font-semibold text-foreground no-underline transition-[background-color,color,transform] duration-[180ms] hover:-translate-y-0.5 focus-visible:-translate-y-0.5"
        >
          Sign in
        </a>
      ) : null}
    </div>
  )
}
