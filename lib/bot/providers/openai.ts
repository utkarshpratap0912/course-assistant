import OpenAI from 'openai'
import { toJsonSchema } from './json-schema'
import type { Provider } from './types'

// OpenAI: Structured Outputs (response_format json_schema, strict) guarantee the reply
// matches the schema. Temperature isn't sent: reasoning models only accept the default.
export const callOpenAI: Provider = async (apiKey, req) => {
  // maxRetries 0: llm.ts already retries and switches models itself.
  const client = new OpenAI({ apiKey, maxRetries: 0, timeout: req.timeoutMs })
  const res = await client.chat.completions.create({
    model: req.model,
    messages: [
      { role: 'system', content: req.system },
      { role: 'user', content: req.prompt },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'reply', strict: true, schema: toJsonSchema(req.responseSchema) },
    },
  })

  const message = res.choices[0]?.message
  if (message?.refusal) throw new Error(`OpenAI declined the request: ${message.refusal}`)
  return {
    raw: message?.content ?? '',
    promptTokens: res.usage?.prompt_tokens ?? null,
    outputTokens: res.usage?.completion_tokens ?? null,
  }
}
