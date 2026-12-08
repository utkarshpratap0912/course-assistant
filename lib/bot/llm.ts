import { GoogleGenerativeAI, type ResponseSchema } from '@google/generative-ai'
import type { z } from 'zod'
import type { LlmFailure } from './types'

// One structured LLM call: JSON mode + response schema, validated with Zod, with a
// timeout, retries across several models, and everything needed to debug it afterwards.

export const MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash'
// Main model: Flash, the strongest model on the free tier. Tried in order when the
// previous model is overloaded (503) or out of quota (429): the Lite models are a
// separate capacity pool with their own quota, so one family's demand spike or limit
// doesn't stop the bot. (gemini-2.5-* is listed but refused for new API keys.)
// Comma-separated in GEMINI_FALLBACK_MODEL.
export const FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite')
  .split(',').map((m) => m.trim()).filter((m) => m && m !== MODEL)
const CHAIN = [MODEL, ...FALLBACK_MODELS]
// Up to 3 attempts of 10s, each on the next model in CHAIN when the last one was busy.
const TIMEOUT_MS = 10_000
const MAX_ATTEMPTS = 3

export interface LlmCall<T> {
  data: T | null
  failure: LlmFailure | null
  error: string | null
  prompt: string
  raw: string
  model: string
  latencyMs: number
  attempts: number
  promptTokens: number | null
  outputTokens: number | null
}

export interface JsonRequest<S extends z.ZodTypeAny> {
  system: string
  prompt: string
  responseSchema: ResponseSchema
  schema: S
  temperature?: number
}

export function classify(err: unknown): LlmFailure {
  const status = (err as { status?: number })?.status
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err)
  // 429 (quota) and 503 (model overloaded) are both "busy, try again shortly".
  if (status === 429 || status === 503 || /\b(429|503)\b|quota|rate limit|too many requests|resource_exhausted|high demand|overloaded|unavailable/i.test(msg)) return 'rate_limited'
  if (/aborted|timed? ?out/i.test(msg)) return 'timeout'
  if (err instanceof SyntaxError || /ZodError|invalid_type|invalid_value/.test(msg)) return 'invalid_output'
  return 'error'
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// A model that has used up its DAILY free quota (e.g. Flash: 20 requests/day) refuses
// every call until the quota resets. Remember that, so turns go straight to a backup
// instead of wasting an attempt (and seconds) on it each time. In memory per server
// instance; a restart simply re-learns it on the first refusal.
const exhaustedUntil = new Map<string, number>()

// "Quota exceeded … requests per day … Please retry in 17h8m36.07s" -> ms until reset.
export function dailyQuotaResetMs(message: string): number | null {
  if (!/429|quota/i.test(message) || !/per ?day|PerDay/i.test(message)) return null
  const m = message.match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i)
  const ms = m ? ((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 : 0
  return ms > 0 ? ms : 60 * 60 * 1000
}

function usableChain(now = Date.now()): string[] {
  const usable = CHAIN.filter((m) => (exhaustedUntil.get(m) ?? 0) <= now)
  return usable.length ? usable : CHAIN // all exhausted: try anyway rather than fail without asking
}

export async function callJson<S extends z.ZodTypeAny>(req: JsonRequest<S>): Promise<LlmCall<z.infer<S>>> {
  const started = Date.now()
  const result: LlmCall<z.infer<S>> = {
    data: null, failure: null, error: null, prompt: req.prompt, raw: '', model: MODEL,
    latencyMs: 0, attempts: 0, promptTokens: null, outputTokens: null,
  }

  if (!process.env.GEMINI_API_KEY) {
    result.failure = 'error'
    result.error = 'GEMINI_API_KEY is not set'
    return result
  }

  const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  const modelFor = (name: string) => client.getGenerativeModel(
    {
      model: name,
      systemInstruction: req.system,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: req.responseSchema,
        temperature: req.temperature ?? 0.2,
      },
    },
    { timeout: TIMEOUT_MS },
  )

  const errors: string[] = []
  const chain = usableChain()
  const skipped = CHAIN.filter((m) => !chain.includes(m))
  if (skipped.length) errors.push(`skipped ${skipped.join(', ')} (daily quota used up until it resets)`)
  result.model = chain[0]
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    result.attempts = attempt
    try {
      const res = await modelFor(result.model).generateContent(req.prompt)
      result.raw = res.response.text()
      result.promptTokens = res.response.usageMetadata?.promptTokenCount ?? null
      result.outputTokens = res.response.usageMetadata?.candidatesTokenCount ?? null
      const cleaned = result.raw.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')
      result.data = req.schema.parse(JSON.parse(cleaned))
      result.failure = null
      result.error = null
      break
    } catch (err) {
      result.failure = classify(err)
      // Keep every attempt's error: the first one (e.g. "overloaded") explains the retry.
      const msg = err instanceof Error ? err.message.slice(0, 1000) : String(err)
      errors.push(`attempt ${attempt} (${result.model}): ${msg}`)
      result.error = errors.join(' | ')
      const resetMs = dailyQuotaResetMs(err instanceof Error ? err.message : String(err))
      if (resetMs) exhaustedUntil.set(result.model, Date.now() + resetMs)
      if (attempt < MAX_ATTEMPTS) {
        // Overloaded, out of quota or too slow: switch to the next model straight away,
        // since retrying the same busy model rarely helps. Other failures (e.g. bad JSON)
        // retry the same model after a short pause.
        const busy = result.failure === 'rate_limited' || result.failure === 'timeout'
        if (busy && chain.length > 1) {
          const next = (chain.indexOf(result.model) + 1) % chain.length
          result.model = chain[next]
          if (next === 0) await sleep(1000)
        } else {
          await sleep(busy ? 1500 : 400)
        }
      }
    }
  }

  result.latencyMs = Date.now() - started
  return result
}
