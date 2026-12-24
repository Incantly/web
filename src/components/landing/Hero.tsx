import { WaitlistButton } from '../WaitlistButton'
import { HeroMascot } from './HeroMascot'
import { InteractiveCloudSky } from './InteractiveCloudSky'
import { signInOpen } from '../../lib/signIn'
import type { ReactNode } from 'react'

type HeroFrameProps = {
  children: ReactNode
}

function HeroFrame({ children }: HeroFrameProps) {
  return (
    <section className="relative z-[2] flex min-h-svh flex-col overflow-hidden bg-[#7EBCFA]" aria-labelledby="hero-heading">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <InteractiveCloudSky className="h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#2b62d9]/14 via-[#2b62d9]/8 to-transparent" />
        {/* Soft center sky halo so white hero text stays crisp even as cartoon clouds drift behind it */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 44% at 50% 48%, rgba(43, 98, 217, 0.34) 0%, rgba(43, 98, 217, 0.14) 55%, transparent 100%)',
          }}
        />
        {/* Soft top atmospheric blend behind the navbar */}
        <div
          className="absolute inset-x-0 top-0 h-24"
          style={{
            background:
              'linear-gradient(to bottom, color-mix(in srgb, #2b62d9 20%, transparent) 0%, transparent 100%)',
          }}
        />
        {/* Seamless bottom fade from sky blue into the next section's bg-canvas */}
        <div
          className="absolute inset-x-0 bottom-0 h-32 sm:h-44"
          style={{
            background:
              'linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--ui-canvas) 28%, transparent) 38%, color-mix(in srgb, var(--ui-canvas) 78%, transparent) 74%, var(--ui-canvas) 100%)',
          }}
        />
      </div>
      <div className="relative z-10 flex min-h-svh flex-1 flex-col">
        {children}
      </div>
    </section>
  )
}

function HeroArtwork() {
  return <HeroMascot />
}

function HeroContent() {
  return (
    <div className="relative z-[1] flex w-full max-w-[47rem] flex-col items-center pt-0 text-center lg:max-w-[64rem]">
      <h1 id="hero-heading" className="m-0 font-display text-[clamp(2.5rem,7vw,5.25rem)] font-normal leading-[0.96] tracking-[-0.06em] text-white drop-shadow-[0_3px_18px_rgba(20,48,96,0.52)] text-balance">A notebook for everything <span className="lg:block">your ideas can become.</span></h1>
      <p className="mt-6 max-w-[35rem] text-[clamp(1rem,1.5vw,1.125rem)] leading-[1.6] text-white/95 drop-shadow-[0_2px_12px_rgba(20,48,96,0.45)] text-pretty sm:mt-7">
        Write a thought. Follow a question. Turn what you are learning into visuals
        and interactive experiences, all inside your notes.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <WaitlistButton className="gloss-btn gloss-btn--fill inline-flex min-h-12 min-w-[10.25rem] items-center justify-center rounded-[0.5625rem] bg-button px-5 text-[0.875rem] font-semibold text-inverse transition-[background-color,color,transform] duration-[180ms] hover:-translate-y-0.5 hover:bg-button-hover focus-visible:-translate-y-0.5 focus-visible:bg-button-hover">Join waitlist</WaitlistButton>
        {signInOpen() ? (
          <a
            href="/auth"
            className="gloss-btn gloss-btn--light inline-flex min-h-12 min-w-[8.25rem] items-center justify-center rounded-[0.5625rem] px-5 text-[0.875rem] font-semibold text-foreground no-underline transition-[background-color,color,transform] duration-[180ms] hover:-translate-y-0.5 focus-visible:-translate-y-0.5"
          >
            Sign in
          </a>
        ) : null}
      </div>
    </div>
  )
}

function HeroPossibilities() {
  return (
    <div className="flex flex-wrap justify-center gap-x-6 gap-y-3 px-5 pb-[max(5.5rem,env(safe-area-inset-bottom))] font-display text-[clamp(1.05rem,2vw,1.45rem)] text-white drop-shadow-[0_1px_12px_rgba(15,35,66,0.28)]" aria-label="What you can do with Incantly">
      <span>Write</span>
      <span>Explore</span>
      <span>Visualize</span>
      <span>Experiment</span>
      <span>Understand</span>
    </div>
  )
}

export const Hero = {
  Frame: HeroFrame,
  Artwork: HeroArtwork,
  Content: HeroContent,
  Possibilities: HeroPossibilities,
}
