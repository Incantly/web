import { describe, expect, it } from 'vitest'
import { safeExternalUrl, safeRelativePath } from './safeUrl'

describe('safeExternalUrl', () => {
  it('accepts https and optional http URLs', () => {
    expect(safeExternalUrl('https://example.com/paper.pdf')).toBe('https://example.com/paper.pdf')
    expect(safeExternalUrl('http://example.com/doc')).toBe('http://example.com/doc')
    expect(safeExternalUrl('http://example.com/doc', { allowHttp: false })).toBeNull()
  })

  it('rejects javascript:, data:, vbscript:, control chars, and protocol-relative URLs', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(safeExternalUrl('  JaVaScRiPt:alert(1)')).toBeNull()
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(safeExternalUrl('vbscript:msgbox(1)')).toBeNull()
    expect(safeExternalUrl('//evil.example/x')).toBeNull()
    expect(safeExternalUrl('https://example.com/\u0000bad')).toBeNull()
  })

  it('enforces allowedHosts when provided', () => {
    expect(safeExternalUrl('https://checkout.polar.sh/abc', { allowHttp: false, allowedHosts: ['.polar.sh'] })).toBe('https://checkout.polar.sh/abc')
    expect(safeExternalUrl('https://evil.example/abc', { allowHttp: false, allowedHosts: ['.polar.sh'] })).toBeNull()
  })

  it('validates safeRelativePath', () => {
    expect(safeRelativePath('/notes/abc')).toBe('/notes/abc')
    expect(safeRelativePath('#section')).toBe('#section')
    expect(safeRelativePath('//evil.example')).toBeNull()
    expect(safeRelativePath('javascript:alert(1)')).toBeNull()
  })
})
