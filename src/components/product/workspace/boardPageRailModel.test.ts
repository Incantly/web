import { describe, expect, it } from 'vitest'
import { mergePictures, railPosition, railTiles } from './boardPageRailModel'

const PAGES = [{ id: 'page:a', name: 'Page 1' }, { id: 'page:b', name: '  ' }, { id: 'page:c', name: 'Proofs' }]

describe('boardPageRailModel', () => {
  it('numbers the pages, rings the current one and adds pictures it has', () => {
    expect(railTiles(PAGES, 'page:b', { 'page:a': 'data:a' })).toEqual([
      { id: 'page:a', number: 1, label: 'Page 1', current: false, picture: 'data:a' },
      { id: 'page:b', number: 2, label: 'Page 2', current: true, picture: null },
      { id: 'page:c', number: 3, label: 'Proofs', current: false, picture: null },
    ])
  })
  it('keeps new pictures over old ones and drops deleted pages', () => {
    expect(mergePictures({ 'page:a': 'old a', 'page:x': 'gone' }, { 'page:a': 'new a', 'page:b': 'b' }, ['page:a', 'page:b', 'page:c'])).toEqual({ 'page:a': 'new a', 'page:b': 'b' })
  })
  it('says where the notebook is', () => {
    expect(railPosition(railTiles(PAGES, 'page:c', {}))).toBe('3 / 3')
    expect(railPosition(railTiles(PAGES, null, {}))).toBe('1 / 3')
  })
})
