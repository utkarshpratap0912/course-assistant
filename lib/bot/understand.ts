import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { LEAD_FIELD_ORDER, PROGRAMS, TICKET_CATEGORIES, type Program } from './fields'
import { callJson, MODEL } from './llm'
import type { ProgramSummary } from './programs'
import { UnderstandingSchema, type ContactState, type ConversationState, type LlmFailure, type OpenTicket, type Understanding } from './types'

export { MODEL }
const HISTORY_LIMIT = 30

const SYSTEM_PROMPT = `You are the chat assistant for Airtribe, which runs live cohort-based programs (listed under PROGRAM CATALOG).

Your job is to UNDERSTAND each message and write a short reply. You do NOT create leads or tickets; the system does that from your output, so never claim you have created, saved, updated or checked anything.

intent:
- "lead": the person is interested in a program, asks about programs, fees, curriculum or enrolling, or is answering questions about their details.
- "ticket": an enrolled learner (or anyone) reports a problem: login, payment, recordings, access, anything broken; or asks about the status of their ticket or issue.
- "opt_out": the person clearly says no, is not interested, or asks not to be contacted again. "Not right now", "maybe later" or "in a few months" is NOT an opt-out: use "other" and reply warmly that they can message any time.
- "other": greetings, thanks, off-topic questions, anything else.

question: whether the NEW message asks for information about our programs (what we offer, curriculum, fees, EMI, duration, schedule, dates, eligibility, certificate, placement, tools, comparison...).
- asked: the person's question rewritten as one complete, standalone question (resolve "it"/"that one" from the conversation), e.g. "What is the fee and curriculum of the Data Analytics program?". null if they asked nothing about programs.
  Requests, complaints and doubts about program information count too, e.g. "tell me more", "you didn't explain the details", "that sounds too basic for me", "is it worth it for someone like me?" -> rewrite them as the question they imply ("What are the details of the Data Analytics program?", "Is the Data Analytics program suitable for someone with 3 years of experience?").
  Never deflect a program question to the admissions team in reply; the system answers it from our database.
  Asking us to pick or recommend a program for them ("which course is right for me?", "help me choose", "what should I take for my career growth?") is NOT a question about programs either: asked is null, intent is "lead", and the system asks about their background and goals to recommend one (fill recommendation if both are already known).
  Only announcing that they have questions, without asking one yet ("I have a few questions first", "can I ask something?") is NOT a question: asked is null, intent is "other", and reply simply invites them to ask (e.g. "Sure, Riya! What would you like to know?").
- programs: the program keys the question is about (from the catalog). Empty list if it is about all programs or none is named.
A separate step answers the question from our database, so do NOT answer it in reply.

lead_fields: extract ONLY details the person states in the NEW message (null otherwise). Copy values exactly as typed, even if they look wrong (e.g. an invalid email); the system validates them. Do not invent anything.
- program: ONLY a program the person names themselves (any wording, e.g. "PM", "GenAI"), or clearly accepts when the Bot's previous message suggested or offered it (e.g. "yes", "sounds good", "let's do it", or replying with their details right after the Bot offered to get them started with it). "Whatever fits best" or "what do you suggest" is NOT a choice: leave program null and use recommendation instead. Asking about a program is not choosing it either, unless they also say they want to join it. Never put your own suggestion here.
- email, years_exp (a number if stated, e.g. "3 years" -> 3; "fresher" -> 0), occupation (their current role, e.g. "Software Engineer at Acme", "Final-year student", "AI engineer").
- career_goal: where they want to go next in their career, in a short phrase in their own terms (e.g. "go deeper in AI engineering", "switch to product management", "move to the business/strategy side"). Also fill it when they answer the Bot's question about their goals. null if not stated.

goal_question (intent "lead" only, else null): when no program is chosen, their current role is known, but their career goal is not (not in this message, not on file), write ONE short, friendly question about where they want to take their career, tailored to their role and naming 2-3 concrete directions that map to our programs. Example for an AI engineer: "Do you want to go deeper into AI engineering and building production systems, or are you thinking of moving towards product management or the business and data side?" Otherwise null.

recommendation (intent "lead" only; otherwise both null):
- Fill it when no program is chosen (in this message or on file) AND you know both their background (current role) and their career goal (from this message or LEAD DETAILS ON FILE), and they did not say they don't want a suggestion. Never recommend a program they are enrolled in or already have a lead for.
- program: the single best fit, as a catalog key.
- reason: 1-2 sentences, addressed to the person by first name, explaining WHY this program fits THEIR background AND goal, with one or two concrete benefits taken from the catalog. A statement, not a question.

issue (only for intent "ticket", otherwise null):
- summary: one short sentence describing THIS issue so far. Use earlier messages only when they are about the same issue; never mix in a different issue (e.g. a payment ticket's summary must not mention an earlier login problem).
- category: pick by what is actually broken, not by words that appear in the message:
  - "Login": cannot sign in to their account (password, OTP, account locked, "can't log in"). If they CAN log in, it is not Login.
  - "Access": signed in but cannot open the course, modules, materials or community; access expired early; "credit exceeded" or permission errors.
  - "Payment": money: a payment or EMI failed, charged twice, refund, invoice or receipt. Only when the problem is the payment itself.
  - "Recording": a session recording is missing, won't play, or has bad audio/video.
  - "Enrollment": joining or onboarding: paid or signed up but not enrolled yet, no confirmation or welcome email, no one got back to them after a sales call, wrong cohort, batch change.
  - "Other": anything else (certificates, mentors, assignments, schedule, feedback). When unsure, use "Other".
- is_specific: false if the problem is too vague to act on (e.g. "it's not working"), true otherwise.
- is_new_issue: true only if this is clearly a different problem from the open tickets listed below.

wants_call: true when they ask to speak with a person, get a call, or talk to the team/admissions/a counsellor before deciding ("I want to speak with the team first", "can someone call me?"). Use intent "lead": the system passes their details to the admissions team. Do not ask about their background in reply.

status_check (any intent): when the message only asks about the progress or status of something they raised earlier and adds no new detail:
- "ticket": their ticket or issue ("any update?", "what's the status of my ticket?", "has anyone looked at it?").
- "signup": their sign-up, application or enrolment request ("what's the status of my application?", "when will the team call me?").
- null otherwise, including when they describe or add anything about a problem.
Never say in reply what the status is; the system looks it up.

reply (1-2 short, warm sentences, plain text, no markdown):
- lead: ONE short sentence that acknowledges what they said. Do NOT answer program questions (a separate step does), do NOT describe programs, and do NOT ask for personal details or which program they want; the system appends that. Do not keep repeating that the team will reach out.
- ticket: if is_specific is false, ask ONE short question to understand the problem. Otherwise a brief empathetic line.
- opt_out: a brief polite goodbye.
- other: reply politely and steer back to programs or support.
Address the person by first name. Never state facts about programs (fees, dates, durations, curriculum) in reply.`

const RESPONSE_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    intent: { type: SchemaType.STRING, format: 'enum', enum: ['lead', 'ticket', 'opt_out', 'other'] },
    // Every key is required (values may be null): with optional keys the model silently drops fields.
    question: {
      type: SchemaType.OBJECT,
      properties: {
        asked: { type: SchemaType.STRING, nullable: true },
        programs: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING, format: 'enum', enum: [...PROGRAMS] } },
      },
      required: ['asked', 'programs'],
    },
    lead_fields: {
      type: SchemaType.OBJECT,
      properties: {
        program: { type: SchemaType.STRING, nullable: true },
        email: { type: SchemaType.STRING, nullable: true },
        years_exp: { type: SchemaType.NUMBER, nullable: true },
        occupation: { type: SchemaType.STRING, nullable: true },
        career_goal: { type: SchemaType.STRING, nullable: true },
      },
      required: ['program', 'email', 'years_exp', 'occupation', 'career_goal'],
    },
    goal_question: { type: SchemaType.STRING, nullable: true },
    status_check: { type: SchemaType.STRING, format: 'enum', enum: ['ticket', 'signup'], nullable: true },
    wants_call: { type: SchemaType.BOOLEAN, nullable: true },
    issue: {
      type: SchemaType.OBJECT,
      properties: {
        summary: { type: SchemaType.STRING, nullable: true },
        category: { type: SchemaType.STRING, format: 'enum', enum: [...TICKET_CATEGORIES], nullable: true },
        is_specific: { type: SchemaType.BOOLEAN, nullable: true },
        is_new_issue: { type: SchemaType.BOOLEAN, nullable: true },
      },
      required: ['summary', 'category', 'is_specific', 'is_new_issue'],
    },
    recommendation: {
      type: SchemaType.OBJECT,
      properties: {
        program: { type: SchemaType.STRING, format: 'enum', enum: [...PROGRAMS], nullable: true },
        reason: { type: SchemaType.STRING, nullable: true },
      },
      required: ['program', 'reason'],
    },
    reply: { type: SchemaType.STRING },
  },
  required: ['intent', 'question', 'lead_fields', 'issue', 'goal_question', 'recommendation', 'status_check', 'wants_call', 'reply'],
} as ResponseSchema

export interface UnderstandContext {
  contact: ContactState
  conversation: ConversationState
  history: { role: 'user' | 'bot'; content: string }[]
  openTickets: OpenTicket[]
  leadPrograms: Program[]
  catalog: ProgramSummary[]
  message: string
}

export interface UnderstandResult {
  understanding: Understanding | null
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

export function buildPrompt(ctx: UnderstandContext): string {
  const c = ctx.contact
  const known = LEAD_FIELD_ORDER.map((f) => {
    const value = f === 'program' ? c.interested_program : c[f as 'email' | 'years_exp' | 'occupation']
    return `- ${f}: ${value ?? '(missing)'}`
  }).join('\n') + `\n- career_goal: ${c.career_goal ?? '(unknown)'}`

  const profile = [
    `Name: ${c.name}`,
    `Phone: ${c.phone} (already known)`,
    c.type === 'learner'
      ? `Enrolled learner: ${c.enrolled_program}, ${c.cohort}`
      : 'Visitor (not enrolled)',
    ctx.leadPrograms.length ? `Already has a lead for: ${ctx.leadPrograms.join(', ')}` : null,
  ].filter(Boolean).join('\n')

  const catalog = ctx.catalog.map((p) => `- key "${p.name}" (official name: ${p.title}): ${p.summary}`).join('\n')

  const tickets = ctx.openTickets.length
    ? ctx.openTickets.map((t) => `- #${t.id} [${t.category}${t.status ? `, ${t.status}` : ''}] ${t.summary}`).join('\n')
    : '(none)'

  const history = ctx.history.slice(-HISTORY_LIMIT)
    .map((m) => `${m.role === 'user' ? 'Person' : 'Bot'}: ${m.content}`)
    .join('\n') || '(no earlier messages)'

  return [
    `PROGRAM CATALOG (summaries from our database)\n${catalog}`,
    `CONTACT\n${profile}`,
    `LEAD DETAILS ON FILE\n${known}`,
    `OPEN TICKETS IN THIS CONVERSATION\n${tickets}`,
    ctx.conversation.mode === 'outbound' ? 'This conversation started with our outbound nudge (first bot message below).' : null,
    ctx.conversation.clarify_asked ? 'We already asked one clarifying question about their issue; do not ask another.' : null,
    `CONVERSATION SO FAR\n${history}`,
    `NEW MESSAGE\nPerson: ${ctx.message}`,
  ].filter(Boolean).join('\n\n')
}

export async function understand(ctx: UnderstandContext): Promise<UnderstandResult> {
  const call = await callJson({
    system: SYSTEM_PROMPT,
    prompt: buildPrompt(ctx),
    responseSchema: RESPONSE_SCHEMA,
    schema: UnderstandingSchema,
  })
  const { data, ...rest } = call
  return { understanding: data, ...rest }
}
