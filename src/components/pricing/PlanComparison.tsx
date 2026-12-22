'use client'

import { Fragment } from 'react'
import { eyebrowClass } from '../../lib/ui'
import { usePricing } from '@/hooks/use-pricing'

/** Every limit, plan by plan. Rows not launched yet say so. Scrolls inside itself on narrow screens. */
export function PlanComparison() {
  const { sections, planNames, canManageBilling, manageBilling, busy } = usePricing()
  return <section className="mx-auto max-w-[76rem] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[clamp(4rem,9vw,6.5rem)] sm:px-6" aria-labelledby="compare-heading">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className={eyebrowClass}>Compare plans</p>
        <h2 id="compare-heading" className="mt-3 font-display text-[clamp(2rem,5vw,3rem)] font-normal leading-[1.05] tracking-[-0.04em] text-foreground">What each plan includes</h2>
      </div>
      {canManageBilling ? <button type="button" disabled={busy} onClick={manageBilling} className="gloss-btn gloss-btn--light inline-flex min-h-11 items-center rounded-[0.625rem] border border-default bg-canvas px-4 text-sm font-medium text-foreground hover:border-strong hover:bg-surface disabled:opacity-60">Manage billing</button> : null}
    </div>

    <div role="region" aria-label="Plan comparison" tabIndex={0} className="mt-8 overflow-x-auto rounded-lg border border-default bg-raised shadow-[0_1px_2px_rgba(15,35,66,0.04)] focus-visible:outline-2 focus-visible:outline-focus">
      <table className="w-full min-w-[40rem] border-collapse text-left text-sm md:table-fixed">
        <thead>
          <tr className="border-b border-default bg-surface">
            <th scope="col" className="w-[40%] px-5 py-4 text-xs font-bold uppercase tracking-[0.07em] text-foreground">
              Features
            </th>
            {planNames.map((name, index) => (
              <th
                key={name}
                scope="col"
                className={`w-[20%] border-l border-default/80 px-5 py-4 text-center font-display text-lg font-semibold text-foreground ${
                  index === 1 ? 'bg-surface' : ''
                }`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        {sections.map((section) => (
          <Fragment key={section.id}>
            <tbody>
              <tr className="border-t border-default bg-surface/75">
                <th scope="colgroup" colSpan={planNames.length + 1} className="px-5 py-3.5 text-left">
                  <span className="block font-display text-lg font-semibold tracking-[-0.01em] text-foreground">
                    {section.title}
                  </span>
                  {section.note ? (
                    <span className="mt-1 block max-w-[46rem] text-xs font-normal leading-5 text-muted">
                      {section.note}
                    </span>
                  ) : null}
                </th>
              </tr>
              {section.rows.map((row) => (
                <tr key={row.label} className="border-t border-default/80 align-middle odd:bg-raised even:bg-surface/30">
                  <th scope="row" className="px-5 py-3.5 font-medium leading-6 text-foreground">
                    <span>{row.label}</span>
                    {row.soon ? (
                      <span className="ml-2 inline-block rounded-full border border-default bg-surface px-2 py-0.5 align-middle text-[0.7rem] font-semibold text-muted">
                        Coming soon
                      </span>
                    ) : null}
                  </th>
                  {row.values.map((value, index) => (
                    <td
                      key={planNames[index]}
                      className={`border-l border-default/80 px-5 py-3.5 text-center leading-6 ${
                        index === 1 ? 'bg-surface/40 font-semibold text-foreground' : 'text-muted'
                      }`}
                    >
                      {value === '✓' ? (
                        <>
                          <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full bg-surface text-xs font-bold text-accent">
                            ✓
                          </span>
                          <span className="sr-only">Included</span>
                        </>
                      ) : value === '–' ? (
                        <>
                          <span aria-hidden="true" className="text-subtle">—</span>
                          <span className="sr-only">Not included</span>
                        </>
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Fragment>
        ))}
      </table>
    </div>
    <p className="mt-4 text-sm leading-6 text-muted">Prices are in US dollars, before tax. Tax for your country is added at checkout.</p>
  </section>
}
