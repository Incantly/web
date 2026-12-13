import { describe, expect, it } from 'vitest'
import { canTransition, defineMachine, transition } from './state-machine'

type State =
  | { tag: 'idle' }
  | { tag: 'working'; id: string }
  | { tag: 'done'; id: string }

type Event =
  | { type: 'START'; id: string }
  | { type: 'FINISH' }
  | { type: 'RESET' }

const machine = defineMachine<State, Event>({
  name: 'test-machine',
  transitions: {
    idle: { START: ['working'] },
    working: { FINISH: ['done'] },
    done: { RESET: ['idle'] },
  },
  reduce(state, event) {
    if (state.tag === 'idle' && event.type === 'START') return { tag: 'working', id: event.id }
    if (state.tag === 'working' && event.type === 'FINISH') return { tag: 'done', id: state.id }
    if (state.tag === 'done' && event.type === 'RESET') return { tag: 'idle' }
    return state
  },
})

describe('state-machine', () => {
  it('applies declared transitions and refuses undeclared ones', () => {
    const s0: State = { tag: 'idle' }
    expect(canTransition(machine, s0, 'START')).toBe(true)
    expect(canTransition(machine, s0, 'FINISH')).toBe(false)
    expect(transition(machine, s0, { type: 'FINISH' })).toBe(s0)

    const s1 = transition(machine, s0, { type: 'START', id: 'a' })
    expect(s1).toEqual({ tag: 'working', id: 'a' })
    // Refuses a second START while working (blocks double submits).
    expect(transition(machine, s1, { type: 'START', id: 'b' })).toBe(s1)

    const s2 = transition(machine, s1, { type: 'FINISH' })
    expect(s2).toEqual({ tag: 'done', id: 'a' })
    expect(transition(machine, s2, { type: 'RESET' })).toEqual({ tag: 'idle' })
  })

  it('throws if reduce returns a tag outside the transition table', () => {
    const broken = defineMachine<State, Event>({
      name: 'broken',
      transitions: { idle: { START: ['working'] }, working: {}, done: {} },
      reduce: () => ({ tag: 'done', id: 'oops' }),
    })
    expect(() => transition(broken, { tag: 'idle' }, { type: 'START', id: 'x' })).toThrow(/Invalid transition/)
  })
})
