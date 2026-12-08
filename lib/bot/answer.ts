import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { z } from 'zod'
import type { Program } from './fields'
import { callJson, type LlmCall } from './llm'
import type { ProgramDetails, ProgramSummary } from './programs'

// Answers a question about our programs from the database, in tiers:
//   1. answer from the `summary` column; the answerer says whether that was enough
//   2. if not, load the `details` column for those programs and answer again
//   3. check: an independent reviewer call verifies the answer covers every part of
//      the question and only states facts from the data. If the summary answer fails
//      the check, escalate to details and check again.
// Whatever is still not covered is admitted, never guessed. If the LLM fails, the
// person gets the program summary straight from the database.

const AnswerSchema = z.object({
  answer: z.string().trim().min(1).max(1500),
  sufficient: z.boolean(),
  missing: z.array(z.string()).nullish().transform((v) => v ?? []),
})

const CheckSchema = z.object({
  complete: z.boolean(),
  grounded: z.boolean(),
  missing: z.array(z.string()).nullish().transform((v) => v ?? []),
  note: z.string().nullish(),
})

const ANSWER_RESPONSE = {
  type: SchemaType.OBJECT,
  properties: {
    answer: { type: SchemaType.STRING },
    sufficient: { type: SchemaType.BOOLEAN },
    missing: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
  },
  required: ['answer', 'sufficient', 'missing'],
} as ResponseSchema

const CHECK_RESPONSE = {
  type: SchemaType.OBJECT,
  properties: {
    complete: { type: SchemaType.BOOLEAN },
    grounded: { type: SchemaType.BOOLEAN },
    missing: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
    note: { type: SchemaType.STRING, nullable: true },
  },
  required: ['complete', 'grounded', 'missing', 'note'],
} as ResponseSchema

const ANSWER_SYSTEM = `You answer a person's question about Airtribe's programs in a chat, using ONLY the facts in DATA.
- Answer the question they actually asked, directly and first. A yes/no or "is it right for me" question gets a clear answer in the first sentence, then the reasons from DATA. Don't just restate the program description.
- Tailor it to the PERSON, but never mention how we classify them (e.g. never say "as a visitor"). If nothing is known about their background, just answer. Use their role and experience to say what in the program is most relevant to them and what will be a refresher. Never describe a program to an experienced person as "for beginners / no experience needed" without explaining how it fits someone like them. If DATA shows the program is foundational and they may outgrow parts of it, say so honestly and point to the parts that add the most value for them.
- Answer every part of the question. Be specific: use the exact numbers, fees (with ₹), durations, schedules and names from DATA.
- ONLY when your answer states a specific fee or date, end with a short note that fees and dates can change and our admissions team confirms them. Otherwise don't add that note.
- If DATA itself says something is not published or that admissions shares it, say exactly that; that counts as answering that part.
- Never guess or add facts that are not in DATA. If DATA lacks something they asked, leave it out of the answer, set sufficient=false and name it in missing.
- sufficient=true only if DATA answered every part of the question (including "not published, admissions shares it"). missing only ever names facts about our programs, never the person's background, goals or a personal recommendation; if the question needs those, answer what DATA covers in one or two sentences and the system will ask them.
- For a long list (curriculum, tools), give a compact overview that covers the whole list, e.g. group the modules into a few lines, rather than cutting it off.
- Plain text for a chat bubble: no markdown, no headings, no bold. Short sentences. A list goes on separate lines, each starting with "- " (at most 8 lines). Under 150 words.
- Do not ask any question at the end; the system adds the next question.`

const CHECK_SYSTEM = `You are a strict reviewer of a chatbot's answer before it is sent.
Given the QUESTION, the PERSON asking, the DATA the answer was based on, and the DRAFT ANSWER:
- complete: true if every part of the QUESTION is addressed by the draft. "Addressed" means actually answered: a yes/no or suitability question ("is it right for someone like me?") needs a direct answer that uses the PERSON's background; a generic program description does not count. A part counts as addressed if the draft answers it OR clearly says it isn't published / admissions will share it. A compact overview of a long list (e.g. curriculum grouped into a few lines) counts as answering "what's the curriculum". Judge against what was ASKED, not against everything in DATA. False only if something the person asked is ignored.
- grounded: true if every fact in the draft (numbers, fees, dates, durations, names, claims) appears in DATA. False if anything is invented or contradicts DATA.
- missing: short names of the parts of the QUESTION that are ignored (e.g. "fee", "start date"). Empty if complete. Never list something the draft says isn't published. Only list facts about our programs: never the PERSON's background or goals, or a personal recommendation (the chatbot asks for those separately), and if that is all that's lacking, set complete to true.
- note: one short sentence explaining your verdict.`

export interface RetrievalStep {
  step: 'answer' | 'check'
  tier: 'summary' | 'details'
  ok: boolean
  model: string
  latency_ms: number
  attempts: number
  prompt_tokens: number | null
  output_tokens: number | null
  result: unknown
  error: string | null
  prompt?: string
  raw?: string
}

export interface RetrievalTrace {
  question: string
  person: string
  programs: Program[]
  steps: RetrievalStep[]
  final_tier: 'summary' | 'details' | 'fallback'
  verified: boolean
  unanswered: string[]
  total_ms: number
}

export interface AnswerResult {
  answer: string
  trace: RetrievalTrace
}

export interface AnswerDeps {
  // Who is asking, in one line (role, experience, goal, enrolment), so answers fit them.
  person?: string
  summaries: ProgramSummary[]
  loadDetails: (names: Program[]) => Promise<ProgramDetails[]>
  call?: typeof callJson
}

const summaryData = (ps: ProgramSummary[]) =>
  ps.map((p) => `PROGRAM: ${p.title} (key: ${p.name})\n${p.summary}`).join('\n\n')

const detailsData = (ps: ProgramDetails[]) =>
  ps.map((p) => `PROGRAM: ${p.title} (key: ${p.name})${p.url ? `\nPage: ${p.url}` : ''}\nInformation as of ${p.as_of}.\n${p.details}`).join('\n\n')

// The deterministic answer when the LLM can't be used: straight from the database.
// `focus` is the programs the question named (empty = it was about all of them).
export function fallbackAnswer(focus: ProgramSummary[], all: ProgramSummary[]): string {
  if (focus.length > 0 && focus.length <= 2 && focus.length < all.length) {
    return focus.map((p) => `Here's a quick overview of ${p.title}: ${p.summary}`).join('\n\n')
  }
  return `We currently offer ${all.map((p) => p.title).join(', ')}. I can share the details of any of them.`
}

// The model sometimes writes a list inline ("Overview: - Parts 1-3 ... - Parts 4-6 ...").
// Put each " - Item" on its own line so it reads as a list in the chat bubble.
// A range like "11 AM - 1 PM" or "10 - 12 hours" is left alone.
export function formatLists(text: string): string {
  return text.replace(/(?<!\d|\b[AaPp]\.?[Mm]\.?)[ \t]+-[ \t]+(?=[A-Z0-9])/g, '\n- ')
}

export function admitMissing(missing: string[]): string {
  const items = missing.map((m) => m.trim().replace(/[.?!]+$/, '')).filter(Boolean).slice(0, 3)
  if (items.length === 0) return ''
  return `I don't have the exact details on ${items.join(', ')} right now, but our admissions team can confirm that for you.`
}

export async function answerProgramQuestion(
  question: string,
  programs: Program[],
  deps: AnswerDeps,
): Promise<AnswerResult> {
  const started = Date.now()
  const call = deps.call ?? callJson
  const person = deps.person?.trim() || '(nothing known)'
  const named = deps.summaries.filter((p) => programs.includes(p.name))
  const focus = named.length ? named : deps.summaries
  const trace: RetrievalTrace = {
    question, person, programs, steps: [], final_tier: 'fallback', verified: false, unanswered: [], total_ms: 0,
  }
  const record = (step: RetrievalStep['step'], tier: RetrievalStep['tier'], c: LlmCall<unknown>) =>
    trace.steps.push({
      step, tier, ok: c.data !== null, model: c.model, latency_ms: c.latencyMs, attempts: c.attempts,
      prompt_tokens: c.promptTokens, output_tokens: c.outputTokens,
      result: c.data, error: c.error ? `${c.failure}: ${c.error}` : null,
      // The exact input and output, so any call can be replayed when debugging.
      prompt: c.prompt, raw: c.raw,
    })
  const done = (answer: string): AnswerResult => {
    trace.total_ms = Date.now() - started
    return { answer, trace }
  }

  const ask = async (tier: RetrievalStep['tier'], data: string) => {
    const c = await call({
      system: ANSWER_SYSTEM,
      prompt: `PERSON\n${person}\n\nDATA\n${data}\n\nQUESTION\n${question}`,
      responseSchema: ANSWER_RESPONSE,
      schema: AnswerSchema,
    })
    record('answer', tier, c)
    return c.data
  }
  const check = async (tier: RetrievalStep['tier'], data: string, draft: string) => {
    const c = await call({
      system: CHECK_SYSTEM,
      prompt: `QUESTION\n${question}\n\nPERSON\n${person}\n\nDATA\n${data}\n\nDRAFT ANSWER\n${draft}`,
      responseSchema: CHECK_RESPONSE,
      schema: CheckSchema,
      temperature: 0,
    })
    record('check', tier, c)
    return c.data
  }

  // Tier 1: summaries.
  let data = summaryData(focus)
  // (`as`: escalate() reassigns these, which TypeScript's narrowing can't see.)
  let tier = 'summary' as RetrievalStep['tier']
  let draft = await ask('summary', data)
  if (!draft) return done(fallbackAnswer(named, deps.summaries))

  let escalated = false as boolean
  const escalate = async () => {
    escalated = true
    const details = await deps.loadDetails(programs)
    if (details.length === 0) return
    const detailData = detailsData(details)
    const better = await ask('details', detailData)
    if (better) {
      draft = better
      data = detailData
      tier = 'details'
    }
  }

  // Tier 2: the answerer itself says the summary wasn't enough.
  if (!draft.sufficient) await escalate()

  // Check before replying; a summary answer that fails it gets one escalation.
  let verdict = await check(tier, data, draft.answer)
  if (verdict && (!verdict.complete || !verdict.grounded) && !escalated) {
    await escalate()
    if (tier === 'details') verdict = await check(tier, data, draft.answer)
  }

  trace.final_tier = tier
  if (verdict && !verdict.grounded) {
    // Never send an answer the reviewer says contains facts not in our data.
    trace.final_tier = 'fallback'
    trace.unanswered = verdict.missing
    return done(fallbackAnswer(named, deps.summaries))
  }

  trace.verified = verdict !== null && verdict.complete && verdict.grounded
  const unanswered = verdict ? (verdict.complete ? [] : verdict.missing) : draft.sufficient ? [] : draft.missing
  trace.unanswered = unanswered
  const admit = admitMissing(unanswered)
  const text = formatLists(draft.answer)
  return done(admit ? `${text}\n\n${admit}` : text)
}
