'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'

export type NoteParamValue = number | { readonly x: number; readonly y: number; readonly z?: number }

export interface NoteParam {
  readonly name: string
  readonly value: NoteParamValue
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly color?: string
  readonly sourceId: string
}

export type NoteParamListener = (param: NoteParam) => void

export interface NoteClockEvent {
  readonly action: 'play' | 'pause' | 'seek'
  readonly t: number
  readonly sourceId: string
}

export type NoteClockListener = (event: NoteClockEvent) => void

/**
 * Per-note reactive parameter bus connecting multiple Solutus figures, standalone
 * slider blocks, and inline live value chips at 60fps without React tree re-renders.
 */
export class NoteParamsStore {
  private readonly params = new Map<string, NoteParam>()
  private readonly listeners = new Map<string, Set<NoteParamListener>>()
  private readonly allListeners = new Set<NoteParamListener>()
  private readonly clockListeners = new Set<NoteClockListener>()

  get(name: string): NoteParam | undefined {
    return this.params.get(name)
  }

  getAll(): readonly NoteParam[] {
    return [...this.params.values()]
  }

  /** Registers metadata for a parameter; preserves an existing live value if another figure already set it. */
  register(param: NoteParam): NoteParam {
    const existing = this.params.get(param.name)
    const next: NoteParam = existing
      ? {
          ...existing,
          min: existing.min ?? param.min,
          max: existing.max ?? param.max,
          step: existing.step ?? param.step,
          color: existing.color ?? param.color,
        }
      : param
    this.params.set(param.name, next)
    if (!existing) this.notify(next)
    return next
  }

  set(name: string, value: NoteParamValue, sourceId: string, meta?: Partial<Omit<NoteParam, 'name' | 'value' | 'sourceId'>>): NoteParam {
    const existing = this.params.get(name)
    const next: NoteParam = {
      name,
      value,
      min: meta?.min ?? existing?.min,
      max: meta?.max ?? existing?.max,
      step: meta?.step ?? existing?.step,
      color: meta?.color ?? existing?.color,
      sourceId,
    }
    this.params.set(name, next)
    this.notify(next)
    return next
  }

  subscribe(name: string, listener: NoteParamListener): () => void {
    let set = this.listeners.get(name)
    if (!set) {
      set = new Set()
      this.listeners.set(name, set)
    }
    set.add(listener)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(name)
    }
  }

  subscribeAll(listener: NoteParamListener): () => void {
    this.allListeners.add(listener)
    return () => {
      this.allListeners.delete(listener)
    }
  }

  emitClock(action: 'play' | 'pause' | 'seek', t: number, sourceId: string): void {
    const event: NoteClockEvent = { action, t, sourceId }
    for (const listener of this.clockListeners) listener(event)
  }

  subscribeClock(listener: NoteClockListener): () => void {
    this.clockListeners.add(listener)
    return () => {
      this.clockListeners.delete(listener)
    }
  }

  private notify(param: NoteParam): void {
    const named = this.listeners.get(param.name)
    if (named) {
      for (const listener of named) listener(param)
    }
    for (const listener of this.allListeners) listener(param)
  }
}

export interface LiveExprEvaluation {
  readonly numeric: number
  readonly formatted: string
  readonly color?: string
}

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; value: string }
  | { kind: 'op'; value: string }

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (/\s/.test(ch)) { i += 1; continue }
    if (/[0-9.]/.test(ch)) {
      let end = i + 1
      while (end < input.length && /[0-9.]/.test(input[end])) end += 1
      const num = Number(input.slice(i, end))
      if (!Number.isFinite(num)) return null
      tokens.push({ kind: 'num', value: num })
      i = end
      continue
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1
      while (end < input.length && /[A-Za-z0-9_]/.test(input[end])) end += 1
      tokens.push({ kind: 'id', value: input.slice(i, end) })
      i = end
      continue
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch })
      i += 1
      continue
    }
    return null
  }
  return tokens
}

const SAFE_FUNCS: Readonly<Record<string, (...args: number[]) => number>> = {
  round: (x, digits = 0) => {
    const factor = 10 ** Math.max(0, Math.min(6, Math.round(digits)))
    return Math.round(x * factor) / factor
  },
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  floor: Math.floor,
  ceil: Math.ceil,
}

/**
 * Safe recursive-descent evaluator for inline live chips like `{{d}}`, `{{w2}}`,
 * or `{{round(100 * d, 1)}}`. Zero `eval`/`Function`.
 */
export function evaluateLiveExpr(expr: string, store: NoteParamsStore): LiveExprEvaluation | null {
  const tokens = tokenize(expr.trim())
  if (!tokens || tokens.length === 0) return null

  let pos = 0
  const referencedColors = new Set<string>()

  const peek = (): Token | undefined => tokens[pos]
  const consume = (): Token => tokens[pos++]

  const parseExpr = (): number | null => {
    let left = parseTerm()
    if (left === null) return null
    while (peek()?.kind === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume().value
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  const parseTerm = (): number | null => {
    let left = parsePower()
    if (left === null) return null
    while (peek()?.kind === 'op' && (peek()?.value === '*' || peek()?.value === '/')) {
      const op = consume().value
      const right = parsePower()
      if (right === null) return null
      left = op === '*' ? left * right : left / right
    }
    return left
  }

  const parsePower = (): number | null => {
    const base = parseUnary()
    if (base === null) return null
    if (peek()?.kind === 'op' && peek()?.value === '^') {
      consume()
      const exp = parsePower()
      if (exp === null) return null
      return base ** exp
    }
    return base
  }

  const parseUnary = (): number | null => {
    if (peek()?.kind === 'op' && peek()?.value === '-') {
      consume()
      const v = parseUnary()
      return v === null ? null : -v
    }
    if (peek()?.kind === 'op' && peek()?.value === '+') {
      consume()
      return parseUnary()
    }
    return parsePrimary()
  }

  const parsePrimary = (): number | null => {
    const tok = peek()
    if (!tok) return null
    if (tok.kind === 'num') {
      consume()
      return tok.value
    }
    if (tok.kind === 'id') {
      consume()
      if (peek()?.kind === 'op' && peek()?.value === '(') {
        const fn = SAFE_FUNCS[tok.value]
        if (!fn) return null
        consume() // '('
        const args: number[] = []
        if (!(peek()?.kind === 'op' && peek()?.value === ')')) {
          while (true) {
            const arg = parseExpr()
            if (arg === null) return null
            args.push(arg)
            if (peek()?.kind === 'op' && peek()?.value === ',') { consume(); continue }
            break
          }
        }
        if (!(peek()?.kind === 'op' && peek()?.value === ')')) return null
        consume() // ')'
        return fn(...args)
      }
      const param = store.get(tok.value)
      if (!param || typeof param.value !== 'number') return null
      if (param.color) referencedColors.add(param.color)
      return param.value
    }
    if (tok.kind === 'op' && tok.value === '(') {
      consume()
      const val = parseExpr()
      if (val === null) return null
      if (!(peek()?.kind === 'op' && peek()?.value === ')')) return null
      consume()
      return val
    }
    return null
  }

  const numeric = parseExpr()
  if (numeric === null || pos !== tokens.length || !Number.isFinite(numeric)) return null
  const formatted = Math.abs(numeric) >= 1000
    ? Math.round(numeric).toLocaleString()
    : Number(numeric.toFixed(2)).toString()
  const color = referencedColors.size === 1 ? [...referencedColors][0] : undefined
  return { numeric, formatted, color }
}

const NoteParamsContext = createContext<NoteParamsStore | null>(null)
const fallbackStore = new NoteParamsStore()

export function NoteParamsProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => new NoteParamsStore(), [])
  return <NoteParamsContext.Provider value={store}>{children}</NoteParamsContext.Provider>
}

export function useNoteParams(): NoteParamsStore {
  return useContext(NoteParamsContext) ?? fallbackStore
}

export function getFallbackNoteParams(): NoteParamsStore {
  return fallbackStore
}
