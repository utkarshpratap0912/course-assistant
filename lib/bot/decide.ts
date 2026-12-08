import {
  GOAL_QUESTION,
  LEAD_FIELD_ORDER,
  LeadField,
  PROGRAMS,
  Program,
  askFor,
  askOrder,
  firstName,
  isValidPhone,
  normalizeCategory,
  normalizeEmail,
  normalizeGoal,
  normalizeOccupation,
  normalizeProgram,
  parseYears,
  reAsk,
} from './fields'
import type {
  ContactState,
  ContactUpdates,
  ConversationState,
  Decision,
  LlmFailure,
  OpenTicket,
  Understanding,
} from './types'

// Replaced with the real id once the ticket row exists.
export const TICKET_ID_TOKEN = '{{ticket_id}}'

export interface DecideInput {
  contact: ContactState
  conversation: ConversationState
  openTickets: OpenTicket[]         // open tickets in this conversation
  contactTickets?: OpenTicket[]     // open tickets across all this contact's conversations, newest last
  leadPrograms: Program[]           // programs this contact already has a lead for
  userMessage: string
  understanding: Understanding | null
  llmFailure?: LlmFailure | null
  // The checked answer to a program question, from the database (lib/bot/answer.ts).
  programAnswer?: string | null
  // The program our previous message offered ("…get you started with the X program?").
  offeredProgram?: Program | null
}

export const offerLine = (p: Program) => `Would you like me to get you started with the ${p} program?`

// Reads back which program our last bot message offered, if any.
export function offeredIn(lastBotMessage: string | null | undefined): Program | null {
  const m = lastBotMessage?.match(/get you started with the (.+?) program[?.]\s*$/)
  const r = m ? normalizeProgram(m[1]) : null
  return r?.ok ? r.value : null
}

export const templates = {
  leadCreated: (c: ContactState, program: Program) =>
    `You're all set, ${firstName(c.name)}! I've passed your details to our admissions team for the ${program} program, and they'll reach out to you shortly.`,
  duplicateLead: (c: ContactState, program: Program) =>
    `Good news, ${firstName(c.name)}: you're already on our list for ${program}, so there's nothing more to fill in. Our team will be in touch soon. Is there anything else I can help with?`,
  optOut: (c: ContactState) =>
    `Understood, ${firstName(c.name)}. We won't reach out to you again. If you ever change your mind, just message us here. Take care!`,
  ticketCreated: (c: ContactState) =>
    `Sorry about the trouble, ${firstName(c.name)}. I've raised a support ticket for this. Your ticket ID is #${TICKET_ID_TOKEN}, and our support team will follow up with you soon.`,
  ticketUpdated: (ticketId: number) =>
    `Thanks, I've added that to your existing ticket #${ticketId} so the support team has the full picture.`,
  ticketStatus: (c: ContactState, t: OpenTicket) =>
    `Your ticket #${t.id} (${t.category} issue) is ${t.status === 'in_progress' ? 'being worked on by our support team' : "still open, and our support team hasn't replied yet"}, ${firstName(c.name)}. They'll follow up with you as soon as there's an update. If anything has changed, tell me and I'll add it to the ticket.`,
  noOpenTicket: (c: ContactState) =>
    `I don't see an open ticket for you, ${firstName(c.name)}. If something still isn't working, tell me what's happening and I'll raise one for you.`,
  signupStatus: (c: ContactState, programs: Program[]) =>
    `You're signed up for ${programs.join(' and ')}, ${firstName(c.name)}. Our admissions team has your details and will reach out to you soon. Is there anything else I can help with?`,
  callRequested: (c: ContactState, program: Program | null) =>
    `Sure, ${firstName(c.name)}! I'll pass your details to our admissions team so they can give you a call${program ? ` about the ${program} program` : ''}.`,
  callAlreadyQueued: (c: ContactState, program: Program) =>
    `Our admissions team already has your details for ${program}, ${firstName(c.name)}, and will give you a call soon. Is there anything else I can help with meanwhile?`,
  recommendFollowUp: (p: Program) =>
    `Would you like to know more about the program in detail, or do you have any questions so far? Whenever you're ready, I can get you started with the ${p} program.`,
  signupIncomplete: (c: ContactState, program: Program, nextQuestion: string) =>
    `You're almost there, ${firstName(c.name)}! Your ${program} sign-up isn't complete yet, so the admissions team doesn't have your details. ${nextQuestion}`,
  noSignup: (c: ContactState) =>
    `You haven't finished signing up yet, ${firstName(c.name)}, so the admissions team doesn't have your details. Would you like to do that now? It only takes a few details.`,
  fallback: (failure: LlmFailure | null | undefined) =>
    failure === 'rate_limited'
      ? "I'm getting a lot of messages right now. Could you send that again in a few seconds?"
      : "Sorry, I'm having a bit of trouble right now. Could you send that again in a moment?",
}

const base = (): Pick<Decision, 'contactUpdates' | 'conversationUpdates' | 'missingFields' | 'invalidFields'> => ({
  contactUpdates: {},
  conversationUpdates: {},
  missingFields: [],
  invalidFields: [],
})

// Keeps the LLM's acknowledgement but drops any question it asked, because the code
// appends the one question that is actually needed. This is what guarantees the bot
// never asks again for a detail it already has.
function statementsOnly(text: string): string {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? []
  return sentences.filter((s) => !s.trim().endsWith('?')).join('').trim()
}

export function decide(input: DecideInput): Decision {
  const { contact, conversation, leadPrograms, understanding: u } = input

  if (!u) {
    return {
      ...base(),
      action: 'fallback',
      reason: `LLM unavailable (${input.llmFailure ?? 'error'}); nothing saved except the messages`,
      reply: templates.fallback(input.llmFailure),
      replySource: 'fallback',
    }
  }

  if (u.intent === 'opt_out') {
    return {
      ...base(),
      action: 'opt_out',
      reason: 'Contact asked not to be contacted; marked not_interested so they are never nudged again',
      reply: templates.optOut(contact),
      replySource: 'template',
      contactUpdates: { status: 'not_interested' },
      conversationUpdates: { active_flow: null },
    }
  }

  if (u.status_check) return decideStatus(input, u.status_check)

  // An answer to our clarifying question belongs to the issue even if it reads as small talk.
  const answeringClarifier = conversation.active_flow === 'ticket' && conversation.clarify_asked && u.intent === 'other'
  if (u.intent === 'ticket' || answeringClarifier) return decideTicket(input, u)

  const leadFieldsGiven = Object.values(u.lead_fields).some((v) => v !== null && v !== undefined && v !== '')
  const inLeadFlow = u.intent === 'lead' || u.wants_call === true || (conversation.active_flow === 'lead' && leadFieldsGiven)
  const answer = input.programAnswer?.trim() || null
  if (inLeadFlow) return optBackIn(contact, withAnswer(decideLead(contact, leadPrograms, u, answer, conversation.active_flow === 'lead', input.offeredProgram ?? null), answer))

  if (answer) {
    return {
      ...base(),
      action: 'answer_question',
      reason: 'Question about our programs; answered from the programs table',
      reply: answer,
      replySource: 'retrieval',
    }
  }

  return {
    ...base(),
    action: 'reply',
    reason: 'No lead or issue in this message; replying and steering back',
    reply: u.reply,
    replySource: 'llm',
  }
}

// Rule: "any update?" is answered from the database and changes nothing. It is not new
// context, so an open ticket keeps its summary and details. Tickets in this chat come
// first, then the contact's other chats (the greeting mentions those too).
function decideStatus(inp: DecideInput, kind: 'ticket' | 'signup'): Decision {
  const { contact, openTickets, leadPrograms } = inp
  const tickets = openTickets.length ? openTickets : inp.contactTickets ?? []
  const ticket = tickets[tickets.length - 1]
  const status = (reason: string, reply: string): Decision =>
    ({ ...base(), action: 'status_update', reason, reply, replySource: 'template' })

  if (kind === 'ticket' || !leadPrograms.length) {
    if (ticket) return status(`Asked for an update; reported ticket #${ticket.id} (${ticket.status ?? 'open'}) without changing it`, templates.ticketStatus(contact, ticket))
    if (kind === 'ticket') return status('Asked about a ticket but they have no open ticket', templates.noOpenTicket(contact))
  }
  if (leadPrograms.length) return status(`Asked about their sign-up; lead exists for ${leadPrograms.join(', ')}`, templates.signupStatus(contact, leadPrograms))

  // Halfway through signing up: say so and ask the next missing detail, so they can finish in one reply.
  const program = contact.interested_program
  const missing = (['email', 'years_exp', 'occupation'] as LeadField[]).filter((f) =>
    f === 'years_exp' ? contact.years_exp === null || contact.years_exp === undefined : !contact[f as 'email' | 'occupation'])
  if (program && missing.length) {
    return {
      ...status(`Asked about their sign-up; ${program} sign-up not finished, missing ${missing.join(', ')}`,
        templates.signupIncomplete(contact, program, askFor(missing, contact.years_exp))),
      conversationUpdates: { active_flow: 'lead' },
      missingFields: missing,
    }
  }
  return status('Asked about their sign-up but no lead exists yet', templates.noSignup(contact))
}

function decideTicket(inp: DecideInput, u: Understanding): Decision {
  const { contact, conversation, openTickets } = inp
  const issue = u.issue
  const category = normalizeCategory(issue.category)
  const details = inp.userMessage.trim()

  // Rule: more context in the same conversation updates the existing ticket,
  // unless the learner clearly raised a different issue.
  if (openTickets.length > 0) {
    const sameCategory = openTickets.find((t) => t.category === category)
    const isDifferentIssue = issue.is_new_issue === true && !sameCategory
    if (!isDifferentIssue) {
      const target = sameCategory ?? openTickets[0]
      return {
        ...base(),
        action: 'update_ticket',
        reason: sameCategory
          ? `Open ticket #${target.id} already covers ${category} in this conversation`
          : `Follow-up context for open ticket #${target.id}`,
        reply: templates.ticketUpdated(target.id),
        replySource: 'template',
        conversationUpdates: { active_flow: 'ticket' },
        ticket: { kind: 'update', ticketId: target.id, summary: issue.summary?.trim() || target.summary, details },
      }
    }
  }

  // Rule: ask at most one clarifying question for a vague issue, then raise the ticket anyway.
  if (issue.is_specific === false && !conversation.clarify_asked) {
    return {
      ...base(),
      action: 'clarify_issue',
      reason: 'Issue too vague to file; asking one clarifying question',
      reply: u.reply,
      replySource: 'llm',
      conversationUpdates: { active_flow: 'ticket', clarify_asked: true },
    }
  }

  const summary = issue.summary?.trim() || details.slice(0, 140)
  return {
    ...base(),
    action: 'create_ticket',
    reason: issue.is_specific === false
      ? 'Still vague after one clarifying question; filing with what we have'
      : `New ${category} issue`,
    reply: templates.ticketCreated(contact),
    replySource: 'template',
    conversationUpdates: { active_flow: 'ticket', clarify_asked: false },
    ticket: { kind: 'create', category, summary, details },
  }
}

// Rule: someone who opted out and later comes back to sign up is active again (they
// reached out themselves). Only a sign-up step counts, not a passing question.
const SIGNUP_ACTIONS = new Set(['collect_lead', 'ask_goal', 'recommend_program', 'create_lead'])
function optBackIn(contact: ContactState, d: Decision): Decision {
  if (contact.status !== 'not_interested' || !SIGNUP_ACTIONS.has(d.action) || d.contactUpdates.status) return d
  return { ...d, contactUpdates: { ...d.contactUpdates, status: 'active' }, reason: `${d.reason}; they opted out earlier but came back to sign up, so marked active again` }
}

// A program question asked mid-flow is answered first, then the flow carries on.
// Collecting turns already use the answer as their opening; template replies get it prepended.
function withAnswer(d: Decision, answer: string | null): Decision {
  if (!answer || d.reply === answer) return d
  const reply = d.reply.startsWith(answer) ? d.reply : `${answer}\n\n${d.reply}`
  return { ...d, reply, reason: `${d.reason}; answered their program question first`, replySource: 'retrieval+template' }
}

function decideLead(
  contact: ContactState, leadPrograms: Program[], u: Understanding, answer: string | null = null, signingUp = false,
  offered: Program | null = null,
): Decision {
  const f = u.lead_fields
  const updates: ContactUpdates = {}
  const invalid: LeadField[] = []

  // Validate each detail the LLM pulled out. Only valid values are saved; invalid ones are re-asked.
  const check = <T>(raw: unknown, field: LeadField, parse: (v: never) => { ok: true; value: T } | { ok: false }, apply: (v: T) => void) => {
    if (raw === null || raw === undefined || raw === '') return
    const r = parse(raw as never)
    if (r.ok) apply(r.value)
    else invalid.push(field)
  }
  check(f.program, 'program', normalizeProgram, (v) => (updates.interested_program = v))
  check(f.email, 'email', normalizeEmail, (v) => (updates.email = v))
  check(f.years_exp, 'years_exp', parseYears, (v) => (updates.years_exp = v))
  check(f.occupation, 'occupation', normalizeOccupation, (v) => (updates.occupation = v))
  // Optional and never re-asked: an unusable goal is simply ignored.
  const goal = normalizeGoal(f.career_goal)
  if (goal.ok) updates.career_goal = goal.value

  // Rule: replying to our "get you started with X?" offer with sign-up details, or by
  // asking for a call, is a yes to X.
  const wantsCall = u.wants_call === true
  const gaveDetails = updates.email !== undefined || updates.years_exp !== undefined || updates.occupation !== undefined
  if (offered && (gaveDetails || wantsCall) &&!updates.interested_program && !contact.interested_program && !leadPrograms.includes(offered)) {
    updates.interested_program = offered
  }

  const merged = { ...contact, ...updates }
  const program = merged.interested_program

  if (program && leadPrograms.includes(program)) {
    // Already a lead for this program. Only say so when they ask to sign up for it again
    // (they named it in this message); a question or comment afterwards just gets answered.
    if (wantsCall) {
      return {
        ...base(),
        action: 'reply',
        reason: `Asked for a call; already a lead for ${program}, so the team already has their details`,
        reply: templates.callAlreadyQueued(contact, program),
        replySource: 'template',
        contactUpdates: updates,
        conversationUpdates: { active_flow: null },
      }
    }
    if (updates.interested_program !== program) {
      return {
        ...base(),
        action: answer ? 'answer_question' : 'reply',
        reason: `Already a lead for ${program}, so nothing to collect; ${answer ? 'answering their question' : 'replying'}`,
        reply: answer ?? u.reply,
        replySource: answer ? 'retrieval' : 'llm',
        contactUpdates: updates,
        conversationUpdates: { active_flow: null },
      }
    }
    return {
      ...base(),
      action: 'duplicate_lead',
      reason: `Contact already has a lead for ${program}`,
      reply: templates.duplicateLead(contact, program),
      replySource: 'template',
      contactUpdates: updates,
      conversationUpdates: { active_flow: null },
    }
  }

  const missing = LEAD_FIELD_ORDER.filter((field) => {
    if (field === 'program') return !merged.interested_program
    if (field === 'years_exp') return merged.years_exp === null || merged.years_exp === undefined
    return !merged[field as 'email' | 'occupation']
  })
  if (!isValidPhone(contact.phone)) missing.push('phone')

  if (invalid.length > 0) {
    const thanks = Object.keys(updates).length > 0 ? 'Thanks! ' : ''
    return {
      ...base(),
      action: 'collect_lead',
      reason: `Invalid value for ${invalid.join(', ')}; asking again`,
      reply: thanks + reAsk(invalid, merged.years_exp),
      replySource: 'template',
      contactUpdates: updates,
      conversationUpdates: { active_flow: 'lead' },
      missingFields: missing,
      invalidFields: invalid,
    }
  }

  // Rule: a lead is complete only when every required detail is present and valid.
  if (missing.length === 0 && program) {
    return {
      ...base(),
      action: 'create_lead',
      reason: 'All six lead details present and valid',
      reply: templates.leadCreated(contact, program),
      replySource: 'template',
      contactUpdates: { ...updates, ...(contact.type === 'visitor' ? { status: 'converted' as const } : {}) },
      conversationUpdates: { active_flow: null },
      lead: {
        full_name: contact.name,
        phone: contact.phone,
        email: merged.email!,
        program,
        years_exp: merged.years_exp!,
        occupation: merged.occupation!,
        career_goal: merged.career_goal ?? null,
      },
    }
  }

  const ack = answer ?? (statementsOnly(u.reply) || 'Great!')
  const collecting = {
    ...base(),
    replySource: 'llm+template' as const,
    contactUpdates: updates,
    conversationUpdates: { active_flow: 'lead' as const },
    missingFields: missing,
  }
  const ask = askOrder(missing)
  const sep = answer ? '\n\n' : ' '

  // They asked about one specific program: after answering, offer that program
  // instead of asking about their background to recommend something else.
  const asked = u.question.programs.map((p) => normalizeProgram(p)).flatMap((r) => (r.ok ? [r.value] : []))

  // Rule: asking for a call is asking for sales to contact them, i.e. a lead. Collect what
  // the admissions team needs (no "let me suggest a program" detour); if no program is
  // known yet, ask which one they want to discuss.
  if (wantsCall) {
    const callAck = templates.callRequested(contact, program ?? null)
    return {
      ...collecting,
      action: 'collect_lead',
      reason: program
        ? `Asked for a call about ${program}; collecting what the team needs: ${missing.join(', ')}`
        : 'Asked for a call but no program known yet; asking which program to discuss',
      reply: program
        ? `${callAck} ${askFor(missing, merged.years_exp)}`
        : `${callAck} Which program would you like to talk to them about: ${PROGRAMS.filter((p) => p !== contact.enrolled_program).join(', ').replace(/, ([^,]*)$/, ' or $1')}?`,
      replySource: 'template',
    }
  }

  // Rule: a question is not a sign-up. If they only asked (no details, not already
  // signing up), answer it and offer to get them started; don't ask for details yet.
  // This matters most after a nudge, where the program is already on file.
  const offer = program ?? (asked.length === 1 ? asked[0] : null)
  const onlyAsked = answer && !signingUp && Object.keys(updates).length === 0 && invalid.length === 0
  if (onlyAsked && offer && !leadPrograms.includes(offer) && offer !== contact.enrolled_program) {
    return {
      ...collecting,
      action: 'answer_question',
      reason: `Answered their question about ${offer}; they haven't asked to sign up yet, so offering instead of collecting details`,
      reply: `${answer}\n\n${offerLine(offer)}`,
      replySource: 'retrieval+template',
      conversationUpdates: { active_flow: null },
      missingFields: [],
    }
  }

  if (!program && answer && asked.length === 1 && !leadPrograms.includes(asked[0]) && asked[0] !== contact.enrolled_program) {
    return {
      ...collecting,
      action: 'collect_lead',
      reason: `Answered their question about ${asked[0]}; asking whether they want to join it`,
      reply: `${answer}\n\n${offerLine(asked[0])}`,
    }
  }

  // No program chosen yet: understand them first, then recommend. Never pick for them.
  if (!program && ask[0] !== 'occupation' && ask[0] !== 'years_exp') {
    if (!merged.career_goal) {
      const q = u.goal_question?.trim()
      // Keep only the question itself: the acknowledgement already thanks them.
      const qOnly = q?.match(/[^.!?]*\?\s*$/)?.[0].trim()
      const tailored = qOnly && qOnly.length <= 300 ? qOnly : null
      return {
        ...collecting,
        action: 'ask_goal',
        reason: 'No program chosen; background known, asking about their career goal before recommending',
        reply: `${ack}${sep}${tailored ?? GOAL_QUESTION}`,
        replySource: tailored ? 'llm' : 'llm+template',
      }
    }

    const rec = normalizeProgram(u.recommendation.program)
    const usable = rec.ok && !leadPrograms.includes(rec.value) && rec.value !== contact.enrolled_program
    if (usable) {
      const why = statementsOnly(u.recommendation.reason ?? '') ||
        `Based on what you've shared, ${firstName(contact.name)}, ${rec.value} looks like the best fit for you.`
      // The recommendation follows from what they just told us, so don't re-list every
      // program as if they hadn't said anything: invite questions, and offer to start.
      return {
        ...collecting,
        action: 'recommend_program',
        reason: `No program chosen; recommended ${rec.value} from their role (${merged.occupation}) and goal (${merged.career_goal}), inviting questions before signing up`,
        reply: `${why}\n\n${templates.recommendFollowUp(rec.value)}`,
      }
    }
  }

  return {
    ...collecting,
    action: 'collect_lead',
    reason: `Still missing: ${missing.join(', ')}`,
    reply: `${ack}${sep}${askFor(ask, merged.years_exp)}`,
  }
}
