import type { Linter } from 'harper.js'

export type SpellcheckSeverity = 'spelling' | 'grammar'

export interface SpellcheckSuggestion {
  replacement: string
  kind: 'replace' | 'remove' | 'insert_after'
}

export interface SpellcheckIssue {
  /** UTF-16 character offset within the linted textblock. */
  start: number
  end: number
  severity: SpellcheckSeverity
  kindPretty: string
  message: string
  problemText: string
  suggestions: SpellcheckSuggestion[]
}

const WASM_URL = '/wasm/harper_wasm_bg.wasm'
const CACHE_MAX_ENTRIES = 256
const MAX_LINT_SPAN_CHARS = 60
const SPELLING_KINDS = new Set(['Spelling', 'Typo', 'BoundaryError'])
const GRAMMAR_KINDS = new Set([
  'Grammar',
  'Agreement',
  'Capitalization',
  'Punctuation',
  'Repetition',
  'Eggcorn',
  'Malapropism',
  'Usage',
])

/** True only for real, actionable spelling & grammar kinds (filters out noisy Readability/Style lints). */
export function isAllowedLintKind(kind: string): boolean {
  return SPELLING_KINDS.has(kind) || GRAMMAR_KINDS.has(kind)
}

let linterPromise: Promise<Linter | null> | null = null
let linterInstance: Linter | null = null
const blockCache = new Map<string, SpellcheckIssue[]>()

let wasmAbortGuardInstalled = false
function installWasmAbortGuard(): void {
  if (wasmAbortGuardInstalled || typeof window === 'undefined') return
  wasmAbortGuardInstalled = true
  window.addEventListener('unhandledrejection', (event) => {
    const msg = event.reason instanceof Error ? event.reason.message : String(event.reason ?? '')
    if (msg.includes('WebAssembly compilation aborted')) {
      event.preventDefault()
    }
  })
}

async function getLinter(): Promise<Linter | null> {
  if (linterInstance) return linterInstance
  if (!linterPromise) {
    installWasmAbortGuard()
    linterPromise = (async () => {
      const harper = await import('harper.js')
      const wasmUrl =
        typeof window !== 'undefined'
          ? new URL(WASM_URL, window.location.origin).href
          : WASM_URL
      const binary = harper.createBinaryModuleFromUrl(wasmUrl, 'full')
      const linter: Linter =
        typeof Worker !== 'undefined'
          ? new harper.WorkerLinter({ binary })
          : new harper.LocalLinter({ binary })
      await linter.setup()
      linterInstance = linter
      return linter
    })().catch(() => {
      linterPromise = null
      return null
    })
  }
  return linterPromise
}

/** Terminates the shared Harper worker and clears cached lints. */
export async function disposeSpellcheckEngine(): Promise<void> {
  blockCache.clear()
  const instance = linterInstance
  linterInstance = null
  linterPromise = null
  if (instance) {
    await instance.dispose().catch(() => {})
  }
}

/** Returns inline LaTeX `$...$` / `$$...$$`, URL, and email ranges to ignore. */
export function findExcludedRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = []
  const patterns = [
    /\$\$[\s\S]+?\$\$/g,
    /(?<!\\|\$)\$(?!\$|\s)[^$\n]+?(?<!\s|\$)\$(?!\$)/g,
    /https?:\/\/[^\s)]+/gi,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  ]
  for (const re of patterns) {
    let match: RegExpExecArray | null
    while ((match = re.exec(text)) !== null) {
      ranges.push({ start: match.index, end: match.index + match[0].length })
    }
  }
  return ranges
}

function overlapsExcluded(
  start: number,
  end: number,
  excluded: ReadonlyArray<{ start: number; end: number }>,
): boolean {
  return excluded.some((r) => start < r.end && end > r.start)
}

/** Filters raw lints against excluded spans, personal dictionary, and ignored words. */
export function filterSpellcheckIssues(
  text: string,
  issues: readonly SpellcheckIssue[],
  ignoredWords: ReadonlySet<string>,
): SpellcheckIssue[] {
  const excluded = findExcludedRanges(text)
  return issues.filter((issue) => {
    if (issue.end <= issue.start) return false
    if (overlapsExcluded(issue.start, issue.end, excluded)) return false
    const key = issue.problemText.trim().toLowerCase()
    if (key && ignoredWords.has(key)) return false
    return true
  })
}

function getCached(text: string): SpellcheckIssue[] | null {
  const hit = blockCache.get(text)
  if (!hit) return null
  blockCache.delete(text)
  blockCache.set(text, hit)
  return hit
}

function setCached(text: string, issues: SpellcheckIssue[]): void {
  if (blockCache.has(text)) blockCache.delete(text)
  while (blockCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = blockCache.keys().next().value
    if (oldest === undefined) break
    blockCache.delete(oldest)
  }
  blockCache.set(text, issues)
}

/**
 * Lints a single textblock using Harper WASM (off main thread via WorkerLinter).
 * Always frees every WASM Lint and Suggestion object immediately after extraction.
 */
export async function lintTextBlock(
  text: string,
  ignoredWords: ReadonlySet<string>,
): Promise<SpellcheckIssue[]> {
  if (!text || text.trim().length < 2) return []

  const cached = getCached(text)
  if (cached) {
    return filterSpellcheckIssues(text, cached, ignoredWords)
  }

  const linter = await getLinter()
  if (!linter) return []

  let rawLints
  try {
    rawLints = await linter.lint(text, { language: 'plaintext', dedup: true })
  } catch {
    return []
  }
  const extracted: SpellcheckIssue[] = []

  for (const lint of rawLints) {
    try {
      const kind = lint.lint_kind()
      if (!isAllowedLintKind(kind)) continue
      const span = lint.span()
      if (span.end - span.start > MAX_LINT_SPAN_CHARS) continue
      const kindPretty = lint.lint_kind_pretty()
      const message = lint.message()
      const problemText = lint.get_problem_text()
      const rawSuggestions = lint.suggestions()
      const suggestions: SpellcheckSuggestion[] = []
      for (const s of rawSuggestions) {
        try {
          const sKind = s.kind()
          suggestions.push({
            replacement: s.get_replacement_text(),
            kind: sKind === 1 ? 'remove' : sKind === 2 ? 'insert_after' : 'replace',
          })
        } finally {
          s.free()
        }
      }
      extracted.push({
        start: span.start,
        end: span.end,
        severity: SPELLING_KINDS.has(kind) ? 'spelling' : 'grammar',
        kindPretty,
        message,
        problemText,
        suggestions: suggestions.slice(0, 4),
      })
    } finally {
      lint.free()
    }
  }

  setCached(text, extracted)
  return filterSpellcheckIssues(text, extracted, ignoredWords)
}
