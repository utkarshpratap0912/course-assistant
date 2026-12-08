import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { describe, expect, it } from 'vitest'
import { classify, pickProvider } from '@/lib/bot/llm'
import { toJsonSchema } from '@/lib/bot/providers/json-schema'

describe('pickProvider', () => {
  it('defaults to Gemini', () => {
    expect(pickProvider({})).toBe('gemini')
  })
  it('uses whichever key is set', () => {
    expect(pickProvider({ ANTHROPIC_API_KEY: 'x' })).toBe('anthropic')
    expect(pickProvider({ OPENAI_API_KEY: 'x' })).toBe('openai')
    expect(pickProvider({ GEMINI_API_KEY: 'x', OPENAI_API_KEY: 'y' })).toBe('gemini')
  })
  it('LLM_PROVIDER wins when several keys are set', () => {
    expect(pickProvider({ GEMINI_API_KEY: 'x', ANTHROPIC_API_KEY: 'y', LLM_PROVIDER: 'anthropic' })).toBe('anthropic')
    expect(pickProvider({ LLM_PROVIDER: 'Claude' })).toBe('anthropic')
  })
})

describe('classify', () => {
  it('treats Anthropic overloaded (529) as busy', () => {
    expect(classify(Object.assign(new Error('Overloaded'), { status: 529 }))).toBe('rate_limited')
  })
})

describe('toJsonSchema', () => {
  const schema = {
    type: SchemaType.OBJECT,
    properties: {
      intent: { type: SchemaType.STRING, format: 'enum', enum: ['lead', 'other'] },
      note: { type: SchemaType.STRING, nullable: true },
      tags: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      extra: { type: SchemaType.OBJECT, properties: { n: { type: SchemaType.NUMBER } }, required: ['n'] },
    },
    required: ['intent', 'tags'],
  } as ResponseSchema

  it('produces strict-mode JSON Schema', () => {
    expect(toJsonSchema(schema)).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['intent', 'note', 'tags', 'extra'],
      properties: {
        intent: { type: 'string', enum: ['lead', 'other'] },
        note: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        tags: { type: 'array', items: { type: 'string' } },
        extra: {
          anyOf: [
            { type: 'object', additionalProperties: false, required: ['n'], properties: { n: { type: 'number' } } },
            { type: 'null' },
          ],
        },
      },
    })
  })
})
