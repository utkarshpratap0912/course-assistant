import { describe, expect, it } from 'vitest'
import { askFor, normalizeEmail, normalizeOccupation, normalizePhone, normalizeProgram, parseYears } from '@/lib/bot/fields'

describe('normalizePhone: one identity per number', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['919876543210', '+919876543210'],
    ['+1 (415) 555-0100', '+14155550100'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizePhone(input)).toEqual({ ok: true, value: expected })
  })

  it.each(['12345', 'abc9876543210', '', '5876543210'])('rejects %s', (input) => {
    expect(normalizePhone(input).ok).toBe(false)
  })
})

describe('normalizeEmail', () => {
  it('lowercases and trims', () => {
    expect(normalizeEmail('  Meera@Example.COM ')).toEqual({ ok: true, value: 'meera@example.com' })
  })
  it.each(['notanemail', 'a@b', 'a@@b.com', 'a..b@x.com', 'meera@example'])('rejects %s', (e) => {
    expect(normalizeEmail(e).ok).toBe(false)
  })
})

describe('normalizeProgram', () => {
  it.each([
    ['PM course', 'Product Management'],
    ['product management', 'Product Management'],
    ['I want to be a PM', 'Product Management'],
    ['data analytics', 'Data Analytics'],
    ['back-end engineering', 'Backend Engineering'],
    ['AI-First Software Engineering', 'Backend Engineering'],
    ['AI-First Product Management', 'Product Management'],
    ['GenAI launchpad', 'Generative AI'],
    ['generative ai', 'Generative AI'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeProgram(input)).toEqual({ ok: true, value: expected })
  })
  it('rejects programs we do not offer', () => {
    expect(normalizeProgram('UX design').ok).toBe(false)
  })
})

describe('parseYears', () => {
  it.each([
    [3, 3],
    ['3 years', 3],
    ['2.5', 2.5],
    ['fresher', 0],
    [0, 0],
  ])('%s -> %s', (input, expected) => {
    expect(parseYears(input)).toEqual({ ok: true, value: expected })
  })
  it.each(['a lot', -1, 99, Number.NaN])('rejects %s', (input) => {
    expect(parseYears(input).ok).toBe(false)
  })
})

describe('normalizeOccupation', () => {
  it('accepts a role', () => {
    expect(normalizeOccupation(' Software  Engineer at Acme ')).toEqual({ ok: true, value: 'Software Engineer at Acme' })
  })
  it('rejects junk', () => {
    expect(normalizeOccupation('1').ok).toBe(false)
  })
})

describe('role examples follow the experience we already know', () => {
  it('drops "Final-year student" for someone with experience', () => {
    expect(askFor(['occupation'], 4)).toBe('Could you share your current role (for example "Software Engineer at Acme")?')
    expect(askFor(['occupation'], '4.0')).not.toMatch(/student/)
  })
  it('offers student examples to a fresher', () => {
    expect(askFor(['occupation'], 0)).toMatch(/"Final-year student" or "Intern at Acme"/)
  })
  it('keeps both when experience is unknown', () => {
    expect(askFor(['occupation'])).toMatch(/"Software Engineer at Acme" or "Final-year student"/)
  })
})
