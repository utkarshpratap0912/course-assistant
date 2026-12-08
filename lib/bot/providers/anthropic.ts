import Anthropic from '@anthropic-ai/sdk'
import { toJsonSchema } from './json-schema'
import type { Provider } from './types'

// Claude: structured outputs (output_config.format = json_schema) guarantee the reply
// matches the schema. Thinking is always on for current Claude models; effort "low"
// keeps a chat turn fast, since these are short classification/answer calls.
// Temperature isn't sent: current Claude models reject it.
// "fallbacks: default" lets the API re-run a request on another Claude model if the
// first one declines it, instead of the turn failing.
export const callAnthropic: Provider = async (apiKey, req) => {
  // maxRetries 0: llm.ts already retries and switches models itself.
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: req.timeoutMs })
  const res = await client.beta.messages.create({
    model: req.model,
    max_tokens: 4096,
    system: req.system,
    messages: [{ role: 'user', content: req.prompt }],
    output_config: {
      effort: 'low',
      format: { type: 'json_schema', schema: toJsonSchema(req.responseSchema) },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  })

  if (res.stop_reason === 'refusal') {
    throw new Error(`Claude declined the request (refusal${res.stop_details?.category ? `: ${res.stop_details.category}` : ''})`)
  }
  if (res.stop_reason === 'max_tokens') throw new Error('Claude reply was cut off (max_tokens)')

  const raw = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  return { raw, promptTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens }
}
