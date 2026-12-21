import { describe, expect, it } from 'vitest'
import { BOX_SIZE, DOCK_INITIAL, foldFrom, foldVerticalFrom, dockKey, orientationFor, parseDock, placeToolbar, pointToSpot, serializeDock, snapSpot, spotToPoint, stepSpot, transition } from './boardDockModel'

const area = { width: 1000, height: 600 }

describe('transition', () => {
  it('folds through closing and opens again', () => {
    expect(transition('open', 'COLLAPSE')).toBe('closing')
    expect(transition('closing', 'SETTLE')).toBe('closed')
    expect(transition('closed', 'EXPAND')).toBe('open')
    expect(transition('closing', 'EXPAND')).toBe('open')
  })
  it('ignores events a phase does not take', () => {
    expect(transition('open', 'SETTLE')).toBe('open')
    expect(transition('closed', 'COLLAPSE')).toBe('closed')
  })
})

describe('spots', () => {
  it('maps fractions of the free space to px and back, clamped inside', () => {
    expect(spotToPoint({ fx: 0, fy: 0 }, area)).toEqual({ x: 8, y: 8 })
    expect(spotToPoint({ fx: 1, fy: 1 }, area)).toEqual({ x: 1000 - 8 - BOX_SIZE, y: 600 - 8 - BOX_SIZE })
    expect(pointToSpot({ x: -50, y: 9999 }, area)).toEqual({ fx: 0, fy: 1 })
    const spot = pointToSpot({ x: 300, y: 200 }, area)
    expect(spotToPoint(spot, area).x).toBeCloseTo(300)
  })
  it('stays inside a smaller window', () => {
    const point = spotToPoint({ fx: 1, fy: 1 }, { width: 320, height: 500 })
    expect(point.x + BOX_SIZE).toBeLessThanOrEqual(320 - 8)
  })
})

describe('snapSpot', () => {
  it('goes into a corner when near two edges', () => {
    expect(snapSpot(pointToSpot({ x: 40, y: 30 }, area), area)).toEqual({ fx: 0, fy: 0 })
    expect(snapSpot(pointToSpot({ x: 920, y: 520 }, area), area)).toEqual({ fx: 1, fy: 1 })
  })
  it('goes onto the nearest edge otherwise', () => {
    const left = snapSpot(pointToSpot({ x: 50, y: 300 }, area), area)
    expect(left.fx).toBe(0)
    expect(spotToPoint(left, area).y).toBeCloseTo(300)
    const top = snapSpot(pointToSpot({ x: 500, y: 60 }, area), area)
    expect(top.fy).toBe(0)
  })
})

describe('stepSpot', () => {
  it('moves one step per arrow key and ignores other keys', () => {
    const from = pointToSpot({ x: 300, y: 200 }, area)
    expect(spotToPoint(stepSpot(from, 'ArrowRight', area)!, area).x).toBeCloseTo(324)
    expect(spotToPoint(stepSpot(from, 'ArrowUp', area)!, area).y).toBeCloseTo(176)
    expect(stepSpot(from, 'Enter', area)).toBeNull()
  })
})

describe('placeToolbar', () => {
  const bar = { width: 500, height: 52 }
  it('opens from the box towards the middle, kept inside', () => {
    expect(placeToolbar({ fx: 0, fy: 0 }, bar, area)).toMatchObject({ left: 8, top: 8, origin: { x: 24, y: 24 } })
    const right = placeToolbar({ fx: 1, fy: 1 }, bar, area)
    expect(right.left + bar.width).toBe(1000 - 8)
    expect(right.top + bar.height).toBe(600 - 8)
  })
  it('never leaves a narrow window', () => {
    expect(placeToolbar({ fx: 1, fy: 0 }, { width: 400, height: 52 }, { width: 320, height: 600 }).left).toBe(8)
  })
})

describe('saved copy', () => {
  it('round-trips per kind and folds a shrinking toolbar', () => {
    expect(dockKey('notebook')).not.toBe(dockKey('whiteboard'))
    expect(parseDock(serializeDock({ phase: 'closing', spot: { fx: 0.2, fy: 1 } }))).toEqual({ phase: 'closed', spot: { fx: 0.2, fy: 1 } })
    expect(parseDock(serializeDock({ phase: 'open', spot: { fx: 0.5, fy: 0 } }))).toEqual({ phase: 'open', spot: { fx: 0.5, fy: 0 } })
  })
  it('falls back on anything missing or wrong', () => {
    expect(parseDock(null)).toEqual(DOCK_INITIAL)
    expect(parseDock('{bad')).toEqual(DOCK_INITIAL)
    expect(parseDock('{"collapsed":true}')).toEqual(DOCK_INITIAL)
    expect(parseDock('{"collapsed":true,"spot":{"fx":5,"fy":-1}}')).toEqual({ phase: 'closed', spot: { fx: 1, fy: 0 } })
  })

  it('folds from the side away from the box', () => {
    expect(foldFrom(500, 560)).toBe('left')
    expect(foldFrom(30, 560)).toBe('right')
    expect(foldVerticalFrom(500, 560)).toBe('top')
    expect(foldVerticalFrom(30, 560)).toBe('bottom')
  })

  it('orients vertically when leaning on the left or right wall, horizontally otherwise', () => {
    expect(orientationFor(null)).toBe('horizontal')
    expect(orientationFor({ fx: 0.5, fy: 0 })).toBe('horizontal')
    expect(orientationFor({ fx: 0.5, fy: 1 })).toBe('horizontal')
    expect(orientationFor({ fx: 0, fy: 0.5 })).toBe('vertical')
    expect(orientationFor({ fx: 1, fy: 0.5 })).toBe('vertical')
    expect(orientationFor({ fx: 0, fy: 0 })).toBe('vertical')
    expect(orientationFor({ fx: 1, fy: 1 })).toBe('vertical')
  })
})
