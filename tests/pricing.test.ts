import { describe, expect, it } from 'vitest'
import { PRICES, callCost, totalUsage } from '@/lib/bot/pricing'

describe('pricing', () => {
  it('prices the current free-tier models at $0', () => {
    expect(callCost({ model: 'gemini-3.5-flash-lite', prompt_tokens: 2000, output_tokens: 200 })).toBe(0)
  })

  it('computes cost from per-million prices once a paid price is set', () => {
    PRICES['test-paid'] = { inputPerMillion: 0.1, outputPerMillion: 0.4, note: 'test' }
    // 2000 * 0.1/1M + 500 * 0.4/1M = 0.0002 + 0.0002
    expect(callCost({ model: 'test-paid', prompt_tokens: 2000, output_tokens: 500 })).toBeCloseTo(0.0004, 10)
    delete PRICES['test-paid']
  })

  it('totals a turn and reports unknown when a model has no price (never a fake $0)', () => {
    expect(totalUsage([
      { model: 'gemini-3.5-flash-lite', prompt_tokens: 2100, output_tokens: 210 },
      { model: 'gemini-3.1-flash-lite', prompt_tokens: 400, output_tokens: 90 },
    ])).toEqual({ calls: 2, prompt_tokens: 2500, output_tokens: 300, cost_usd: 0 })

    expect(totalUsage([
      { model: 'gemini-3.5-flash-lite', prompt_tokens: 100, output_tokens: 10 },
      { model: 'some-new-model', prompt_tokens: 100, output_tokens: 10 },
    ]).cost_usd).toBeNull()
  })
})
