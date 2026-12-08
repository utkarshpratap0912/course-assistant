// LLM prices in USD per 1M tokens, by model. The current key is on Google AI Studio's
// free tier, so both models cost $0. When moving to a paid key or another model, put
// its real prices here: every turn's cost is computed with these and stored on the
// decision row at the time, so past conversations keep the cost they actually incurred.
// A model missing from this table is reported as "price unknown", never as $0.

export interface Price {
  inputPerMillion: number
  outputPerMillion: number
  note: string
}

export const PRICES: Record<string, Price> = {
  'gemini-3.5-flash-lite': { inputPerMillion: 0, outputPerMillion: 0, note: 'free tier' },
  'gemini-3.1-flash-lite': { inputPerMillion: 0, outputPerMillion: 0, note: 'free tier' },
  'gemini-3.5-flash': { inputPerMillion: 0, outputPerMillion: 0, note: 'free tier' },
  // Anthropic API list prices (used when ANTHROPIC_API_KEY is the provider).
  'claude-opus-5-5': { inputPerMillion: 4, outputPerMillion: 20, note: 'Anthropic list price' },
  'claude-sonnet-5-5': { inputPerMillion: 2, outputPerMillion: 10, note: 'Anthropic list price' },
  'claude-haiku-5-5': { inputPerMillion: 0.1, outputPerMillion: 0.5, note: 'Anthropic list price (prompts up to 100K tokens)' },
  // OpenAI models: add the model's current price here to see cost; until then it shows as unknown.
}

export interface CallUsage {
  model: string
  prompt_tokens: number | null
  output_tokens: number | null
}

export interface Usage {
  calls: number
  prompt_tokens: number
  output_tokens: number
  cost_usd: number | null   // null when a model has no price in PRICES
}

export function callCost(c: CallUsage): number | null {
  const p = PRICES[c.model]
  if (!p) return null
  return ((c.prompt_tokens ?? 0) * p.inputPerMillion + (c.output_tokens ?? 0) * p.outputPerMillion) / 1_000_000
}

// Totals for one turn (or a whole conversation). Calls that returned no token counts
// (e.g. failed attempts, which aren't billed) count as zero tokens.
export function totalUsage(calls: CallUsage[]): Usage {
  let cost: number | null = 0
  for (const c of calls) {
    const x = callCost(c)
    cost = cost === null || x === null ? null : cost + x
  }
  return {
    calls: calls.length,
    prompt_tokens: calls.reduce((s, c) => s + (c.prompt_tokens ?? 0), 0),
    output_tokens: calls.reduce((s, c) => s + (c.output_tokens ?? 0), 0),
    cost_usd: cost,
  }
}
