import { describe, expect, it } from 'vitest'
import { dailyQuotaResetMs } from '@/lib/bot/llm'

describe('dailyQuotaResetMs', () => {
  it('reads the reset time from a daily-quota 429', () => {
    const msg = '[429 Too Many Requests] Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, description: Generate content requests per day limit exceeded on Free Tier. Please retry in 17h8m36.0797756s.'
    expect(dailyQuotaResetMs(msg)).toBe(((17 * 60 + 8) * 60 + 36.0797756) * 1000)
  })
  it('ignores per-minute limits and overload errors (those clear in seconds)', () => {
    expect(dailyQuotaResetMs('[429 Too Many Requests] requests per minute exceeded. Please retry in 20s.')).toBeNull()
    expect(dailyQuotaResetMs('[503 Service Unavailable] This model is currently experiencing high demand.')).toBeNull()
  })
})
