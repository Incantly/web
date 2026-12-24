import { describe, expect, it, vi } from 'vitest'

// The module is bundled into the Workers server graph, where `src/` is not on disk.
// Importing it must not read build assets; only rendering a card may.
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    readFileSync: vi.fn((path: Parameters<typeof actual.readFileSync>[0], ...rest: unknown[]) => {
      if (String(path).endsWith('globals.css')) throw new Error('filesystem read during module import')
      return (actual.readFileSync as (...args: unknown[]) => unknown)(path, ...rest)
    }),
  }
})

describe('ogCard', () => {
  it('can be imported without reading files from disk', async () => {
    const { readFileSync } = await import('node:fs')
    const mod = await import('./ogCard')
    expect(mod.ogSize).toEqual({ width: 1200, height: 630 })
    expect(readFileSync).not.toHaveBeenCalled()
  })
})
