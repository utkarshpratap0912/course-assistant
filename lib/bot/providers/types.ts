import type { ResponseSchema } from '@google/generative-ai'

// What every provider gets: one system prompt, one user prompt, and the schema the
// reply must follow. What every provider returns: the raw JSON text and token counts.
// Retries, fallbacks, parsing and validation live in llm.ts, the same for all of them.

export interface ProviderRequest {
  model: string
  system: string
  prompt: string
  responseSchema: ResponseSchema
  temperature: number
  timeoutMs: number
}

export interface ProviderResponse {
  raw: string
  promptTokens: number | null
  outputTokens: number | null
}

export type Provider = (apiKey: string, req: ProviderRequest) => Promise<ProviderResponse>
