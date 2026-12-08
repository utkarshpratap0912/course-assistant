import { describe, expect, it } from 'vitest'
import { admitMissing, answerProgramQuestion, fallbackAnswer, formatLists } from '@/lib/bot/answer'
import type { LlmCall } from '@/lib/bot/llm'
import type { ProgramDetails, ProgramSummary } from '@/lib/bot/programs'

const summaries: ProgramSummary[] = [
  { name: 'Data Analytics', title: 'Data Analytics', summary: 'DA summary. Admissions shares fees.' },
  { name: 'Product Management', title: 'AI-First Product Management', summary: 'PM summary. 16 weeks, ₹1,75,000.' },
]
const details: ProgramDetails[] = [
  { ...summaries[1], details: 'PM details: weekends 11-1, EMI available.', url: 'https://x', as_of: '2026-12-08' },
]

type Reply = Record<string, unknown> | null
// A scripted LLM: returns the queued replies in order and records every prompt it saw.
function scripted(replies: Reply[]) {
  const prompts: string[] = []
  const call = async (req: { prompt: string }) => {
    prompts.push(req.prompt)
    const data = replies.shift() ?? null
    return {
      data, failure: data ? null : 'error', error: data ? null : 'boom', prompt: req.prompt, raw: '',
      model: 'test', latencyMs: 1, attempts: 1, promptTokens: 10, outputTokens: 5,
    } as LlmCall<never>
  }
  return { call: call as never, prompts }
}

const deps = (call: never, loaded: string[][] = []) => ({
  summaries,
  loadDetails: async (names: string[]) => { loaded.push(names); return details },
  call,
})

describe('answerProgramQuestion', () => {
  it('answers from the summary when it is enough and the check passes (no details query)', async () => {
    const llm = scripted([
      { answer: 'PM is 16 weeks.', sufficient: true, missing: [] },
      { complete: true, grounded: true, missing: [], note: 'ok' },
    ])
    const loaded: string[][] = []
    const r = await answerProgramQuestion('How long is PM?', ['Product Management'], deps(llm.call, loaded))
    expect(r.answer).toBe('PM is 16 weeks.')
    expect(r.trace).toMatchObject({ final_tier: 'summary', verified: true })
    expect(r.trace.steps.map((s) => `${s.step}:${s.tier}`)).toEqual(['answer:summary', 'check:summary'])
    expect(loaded).toEqual([])
    expect(llm.prompts[0]).toContain('PM summary')
    expect(llm.prompts[0]).not.toContain('DA summary') // only the program asked about
  })

  it('queries details when the summary is not enough, and checks the details answer', async () => {
    const llm = scripted([
      { answer: 'PM is 16 weeks.', sufficient: false, missing: ['schedule'] },
      { answer: 'Sessions are on weekends 11-1.', sufficient: true, missing: [] },
      { complete: true, grounded: true, missing: [], note: 'ok' },
    ])
    const loaded: string[][] = []
    const r = await answerProgramQuestion('When are PM classes?', ['Product Management'], deps(llm.call, loaded))
    expect(loaded).toEqual([['Product Management']])
    expect(r.answer).toBe('Sessions are on weekends 11-1.')
    expect(r.trace.steps.map((s) => `${s.step}:${s.tier}`)).toEqual(['answer:summary', 'answer:details', 'check:details'])
    expect(r.trace).toMatchObject({ final_tier: 'details', verified: true })
    expect(llm.prompts[1]).toContain('weekends 11-1')
  })

  it('escalates to details when the check finds the summary answer incomplete', async () => {
    const llm = scripted([
      { answer: 'PM is 16 weeks.', sufficient: true, missing: [] },
      { complete: false, grounded: true, missing: ['EMI'], note: 'EMI not answered' },
      { answer: 'PM is 16 weeks with EMI available.', sufficient: true, missing: [] },
      { complete: true, grounded: true, missing: [], note: 'ok' },
    ])
    const r = await answerProgramQuestion('PM length and EMI?', ['Product Management'], deps(llm.call))
    expect(r.answer).toBe('PM is 16 weeks with EMI available.')
    expect(r.trace.steps.map((s) => `${s.step}:${s.tier}`)).toEqual([
      'answer:summary', 'check:summary', 'answer:details', 'check:details',
    ])
    expect(r.trace.verified).toBe(true)
  })

  it('admits what is still not covered instead of guessing', async () => {
    const llm = scripted([
      { answer: 'PM is 16 weeks.', sufficient: false, missing: ['placement guarantee'] },
      { answer: 'PM is 16 weeks with EMI.', sufficient: false, missing: ['placement guarantee'] },
      { complete: false, grounded: true, missing: ['placement guarantee'], note: 'not in data' },
    ])
    const r = await answerProgramQuestion('Is placement guaranteed?', ['Product Management'], deps(llm.call))
    expect(r.answer).toBe(`PM is 16 weeks with EMI.\n\n${admitMissing(['placement guarantee'])}`)
    expect(r.trace.unanswered).toEqual(['placement guarantee'])
    expect(r.trace.verified).toBe(false)
  })

  it('never sends an answer the check says is not grounded in our data', async () => {
    const llm = scripted([
      { answer: 'PM costs ₹99.', sufficient: true, missing: [] },
      { complete: true, grounded: false, missing: [], note: 'price invented' },
      { answer: 'PM costs ₹42.', sufficient: true, missing: [] },
      { complete: true, grounded: false, missing: [], note: 'still invented' },
    ])
    const r = await answerProgramQuestion('PM fee?', ['Product Management'], deps(llm.call))
    expect(r.answer).toBe(fallbackAnswer([summaries[1]], summaries))
    expect(r.trace.final_tier).toBe('fallback')
  })

  it('falls back to the database summary when the LLM fails', async () => {
    const llm = scripted([null])
    const r = await answerProgramQuestion('Tell me about PM', ['Product Management'], deps(llm.call))
    expect(r.answer).toBe("Here's a quick overview of AI-First Product Management: PM summary. 16 weeks, ₹1,75,000.")
    expect(r.trace.final_tier).toBe('fallback')
    expect(r.trace.steps[0].error).toContain('boom')
  })
})

describe('formatLists', () => {
  it('puts inline list items on their own lines and leaves hyphenated words alone', () => {
    expect(formatLists('Overview: - Parts 1-3 cover basics. - Parts 4-6 cover SQL. AI-first tools.'))
      .toBe('Overview:\n- Parts 1-3 cover basics.\n- Parts 4-6 cover SQL. AI-first tools.')
  })

  it('does not break a time or number range into a list item', () => {
    const line = '- Schedule: Weekends (Sat and Sun, 11 AM - 1 PM IST), 10 - 12 hours per week'
    expect(formatLists(line)).toBe(line)
  })
})

describe('fallbackAnswer', () => {
  it('lists every program when the question is about all of them', () => {
    expect(fallbackAnswer(summaries, summaries)).toBe(
      'We currently offer Data Analytics, AI-First Product Management. I can share the details of any of them.',
    )
  })
})
