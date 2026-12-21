import { describe, expect, it } from 'vitest'
import { BAR_TOOLS, boardFileName, describeKey, keyPressOf, pageSwitch, splitToolbar, withKey } from './boardToolbarModel'

// The SDK's default tools, in its order.
const SDK_TOOLS = ['select', 'hand', 'pen', 'highlighter', 'eraser', 'laser', 'lasso', 'rect', 'ellipse', 'arrow', 'line', 'text', 'sticky', 'frame', 'ask', 'triangle', 'diamond', 'star']
  .map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) }))

describe('boardToolbarModel', () => {
  it('keeps the everyday tools on the bar, in bar order', () => {
    const { bar } = splitToolbar([...SDK_TOOLS].reverse(), 'pen')
    expect(bar.map((tool) => tool.id)).toEqual([...BAR_TOOLS])
  })
  it('puts every other tool, then the actions, in the menu, without Ask', () => {
    const { overflow } = splitToolbar(SDK_TOOLS, 'pen')
    expect(overflow.map((entry) => entry.id)).toEqual(['laser', 'lasso', 'line', 'sticky', 'frame', 'triangle', 'diamond', 'star', 'image', 'figure', 'graph', 'geometry', 'scientific', 'probability', 'space', 'fix'])
    expect(overflow.find((entry) => entry.id === 'sticky')?.label).toBe('Sticky note')
    expect(overflow.find((entry) => entry.id === 'space')).toMatchObject({ kind: 'action', label: '3D', mode: 'graphing3d' })
  })
  it('shows a tool picked from the menu on the bar', () => {
    expect(splitToolbar(SDK_TOOLS, 'star').picked?.id).toBe('star')
    expect(splitToolbar(SDK_TOOLS, 'pen').picked).toBeNull()
  })
  it('skips bar tools the board does not have', () => {
    expect(splitToolbar(SDK_TOOLS.filter((tool) => tool.id !== 'text'), 'pen').bar.map((tool) => tool.id)).not.toContain('text')
  })
  it('places the page switcher', () => {
    const pages = [{ id: 'a', name: 'Page 1' }, { id: 'b', name: '' }, { id: 'c', name: 'Page 3' }]
    expect(pageSwitch(pages, 'a')).toEqual({ index: 0, count: 3, name: 'Page 1', canPrev: false, canNext: true })
    expect(pageSwitch(pages, 'b')).toEqual({ index: 1, count: 3, name: 'Page 2', canPrev: true, canNext: true })
    expect(pageSwitch(pages, 'c')).toMatchObject({ canPrev: true, canNext: false })
    expect(pageSwitch(pages, null).index).toBe(0)
  })
  it('turns key-map strings into key presses', () => {
    expect(keyPressOf('mod+=')).toEqual({ key: '=', down: true, repeat: false, mod: true, shift: false, alt: false })
    expect(keyPressOf('mod++')).toMatchObject({ key: '+', mod: true })
    expect(keyPressOf('shift+0')).toMatchObject({ key: '0', shift: true, mod: false })
    expect(keyPressOf('p')).toMatchObject({ key: 'p', shift: false, mod: false })
  })
  it('describes keys for tooltips', () => {
    expect(describeKey('mod+shift+z', true)).toBe('⌘⇧Z')
    expect(describeKey('mod+shift+z', false)).toBe('Ctrl+Shift+Z')
    expect(withKey('Pen', ['p'], false)).toBe('Pen (P)')
    expect(withKey('Laser', [], false)).toBe('Laser')
  })
  it('names the download after the board', () => {
    expect(boardFileName('Maths: week 2')).toBe('Maths-week-2.incantly-board')
    expect(boardFileName('  ')).toBe('board.incantly-board')
  })
})
