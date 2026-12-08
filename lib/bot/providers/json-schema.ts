import type { ResponseSchema } from '@google/generative-ai'

// The bot's response schemas are written once, in Gemini's format (SchemaType + nullable).
// Claude and OpenAI take standard JSON Schema in strict mode instead, which needs:
//   - additionalProperties: false on every object
//   - every property listed in `required` (an optional field becomes "may be null")
// This converts one into the other, so the prompts and schemas stay provider-neutral.

type Json = Record<string, unknown>

export function toJsonSchema(schema: ResponseSchema): Json {
  const s = schema as unknown as Json
  const type = String(s.type).toLowerCase()
  let out: Json

  if (type === 'object') {
    const props = (s.properties ?? {}) as Record<string, ResponseSchema>
    const required = new Set((s.required as string[] | undefined) ?? [])
    const properties: Json = {}
    for (const [key, value] of Object.entries(props)) {
      const converted = toJsonSchema(value)
      // Strict mode wants every key required: a key that was optional may now be null.
      properties[key] = required.has(key) || (value as unknown as Json).nullable ? converted : nullable(converted)
    }
    out = { type: 'object', properties, required: Object.keys(props), additionalProperties: false }
  } else if (type === 'array') {
    out = { type: 'array', items: s.items ? toJsonSchema(s.items as ResponseSchema) : {} }
  } else {
    out = { type }
    if (Array.isArray(s.enum)) out.enum = s.enum
  }

  if (typeof s.description === 'string') out.description = s.description
  return s.nullable ? nullable(out) : out
}

function nullable(schema: Json): Json {
  if (Array.isArray(schema.anyOf)) return schema
  return { anyOf: [schema, { type: 'null' }] }
}
