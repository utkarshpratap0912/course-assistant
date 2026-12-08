import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { query, transaction } from '@/lib/db'
import logger from '@/lib/logger'
import { decide, offeredIn, templates, TICKET_ID_TOKEN } from '@/lib/bot/decide'
import { understand, type UnderstandResult } from '@/lib/bot/understand'
import { firstName, normalizeProgram, type Program } from '@/lib/bot/fields'
import { answerProgramQuestion, type AnswerResult } from '@/lib/bot/answer'
import { loadDetails, loadSummaries } from '@/lib/bot/programs'
import { totalUsage } from '@/lib/bot/pricing'
import type { Action, ContactState, ContactUpdates, ConversationState, Decision, OpenTicket, Understanding } from '@/lib/bot/types'

const BodySchema = z.object({
  conversation_id: z.number().int().positive(),
  content: z.string().trim().min(1).max(2000),
})

interface ConversationRow extends ConversationState {
  contact_id: number
  name: string
  phone: string
  type: ContactState['type']
  status: ContactState['status']
  enrolled_program: Program | null
  cohort: string | null
  interested_program: Program | null
  email: string | null
  years_exp: number | null
  occupation: string | null
  career_goal: string | null
}

export async function POST(req: NextRequest) {
  const started = Date.now()
  const requestId = crypto.randomUUID()
  const log = logger.child({ requestId, route: '/api/chat' })

  const parsed = BodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'conversation_id and a non-empty message (max 2000 chars) are required' }, { status: 400 })
  }
  const { conversation_id: conversationId, content } = parsed.data

  try {
    // 1. Load everything the bot needs to know, fresh from the database.
    const { rows } = await query<ConversationRow>(
      `SELECT c.id, c.mode, c.active_flow, c.clarify_asked, c.contact_id,
              co.name, co.phone, co.type, co.status, co.enrolled_program, co.cohort,
              co.interested_program, co.email, co.years_exp, co.occupation, co.career_goal
         FROM conversations c JOIN contacts co ON co.id = c.contact_id
        WHERE c.id = $1`,
      [conversationId],
    )
    const row = rows[0]
    if (!row) return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })

    const conversation: ConversationState = {
      id: row.id, mode: row.mode, active_flow: row.active_flow, clarify_asked: row.clarify_asked,
    }
    const contact: ContactState = {
      id: row.contact_id, name: row.name, phone: row.phone, type: row.type, status: row.status,
      enrolled_program: row.enrolled_program, cohort: row.cohort, interested_program: row.interested_program,
      email: row.email, years_exp: row.years_exp, occupation: row.occupation, career_goal: row.career_goal,
    }

    const [history, tickets, leads, catalog] = await Promise.all([
      query<{ role: 'user' | 'bot'; content: string }>(
        'SELECT role, content FROM messages WHERE conversation_id = $1 ORDER BY created_at, id', [conversationId]),
      query<OpenTicket & { conversation_id: number }>(
        `SELECT id, conversation_id, category, summary, status FROM tickets
          WHERE contact_id = $1 AND status IN ('open', 'in_progress') ORDER BY created_at, id`, [contact.id]),
      query<{ program: Program }>('SELECT program FROM leads WHERE contact_id = $1', [contact.id]),
      loadSummaries(),
    ])
    // Updates stay within this conversation (one ticket per issue per chat);
    // status questions can see the contact's tickets from earlier chats too.
    const contactTickets: OpenTicket[] = tickets.rows.map((t) => ({ id: t.id, category: t.category, summary: t.summary, status: t.status }))
    const openTickets = contactTickets.filter((_, i) => tickets.rows[i].conversation_id === conversationId)
    const leadPrograms = leads.rows.map((l) => l.program)

    // 2. LLM: understand the message (intent + details). Never throws; failures come back as data.
    const llm = await understand({
      contact, conversation, history: history.rows, openTickets, leadPrograms, catalog, message: content,
    })
    log.info({ conversationId, intent: llm.understanding?.intent, failure: llm.failure, latencyMs: llm.latencyMs, attempts: llm.attempts }, 'LLM understood message')

    // 3. A question about our programs is answered from the programs table
    //    (summary -> details if needed -> checked before replying).
    const u = llm.understanding
    let retrieval: AnswerResult | null = null
    if (u?.question.asked && u.intent !== 'ticket' && u.intent !== 'opt_out') {
      const programs = u.question.programs.flatMap((p) => {
        const r = normalizeProgram(p)
        return r.ok ? [r.value] : []
      })
      retrieval = await answerProgramQuestion(u.question.asked, programs, {
        summaries: catalog, loadDetails, person: describePerson(contact, u, leadPrograms),
      })
      log.info({ conversationId, tier: retrieval.trace.final_tier, verified: retrieval.trace.verified, ms: retrieval.trace.total_ms }, 'Program question answered')
    }

    // 4. Code: apply the business rules and decide what to do.
    const decision = decide({
      contact, conversation, openTickets, contactTickets, leadPrograms, userMessage: content,
      // Skip our "send that again" fallbacks: the person is resending, so the offer before still stands.
      offeredProgram: offeredIn(history.rows.filter((m) => m.role === 'bot' && !FALLBACK_REPLIES.has(m.content)).at(-1)?.content),
      understanding: u, llmFailure: llm.failure, programAnswer: retrieval?.answer ?? null,
    })

    // 5. Persist all of it atomically.
    const outcome = await transaction((client) =>
      persist(client, { requestId, started, conversationId, contact, conversation, openTickets, leadPrograms, content, llm, decision, retrieval }),
    )

    log.info({ conversationId, action: outcome.action, leadId: outcome.leadId, ticketId: outcome.ticketId, totalMs: Date.now() - started }, 'Turn complete')

    return NextResponse.json({
      reply: outcome.reply,
      intent: llm.understanding?.intent ?? null,
      action: outcome.action,
      lead_id: outcome.leadId,
      ticket_id: outcome.ticketId,
      request_id: requestId,
    })
  } catch (err) {
    log.error({ err, conversationId }, 'Chat turn failed; transaction rolled back, nothing saved')
    return NextResponse.json(
      { error: "Sorry, something went wrong on our side and your message wasn't saved. Please try again.", request_id: requestId },
      { status: 500 },
    )
  }
}

const FALLBACK_REPLIES = new Set([templates.fallback('rate_limited'), templates.fallback('error')])

// One line about who is asking, for tailoring program answers. Details said in this
// very message (e.g. "I have 3 years of experience") count too.
function describePerson(c: ContactState, u: Understanding, leadPrograms: Program[]): string {
  const f = u.lead_fields
  const role = f.occupation || c.occupation
  const years = f.years_exp ?? c.years_exp
  const goal = f.career_goal || c.career_goal
  return [
    firstName(c.name),
    c.type === 'learner' ? `enrolled learner in ${c.enrolled_program} (${c.cohort})` : null,
    role ? `current role: ${role}` : null,
    years !== null && years !== undefined && years !== '' ? `work experience: ${years} years` : null,
    goal ? `career goal: ${goal}` : null,
    leadPrograms.length ? `already signed up (lead) for: ${leadPrograms.join(', ')}` : null,
  ].filter(Boolean).join('; ')
}

interface PersistInput {
  requestId: string
  started: number
  conversationId: number
  contact: ContactState
  conversation: ConversationState
  openTickets: OpenTicket[]
  leadPrograms: Program[]
  content: string
  llm: UnderstandResult
  decision: Decision
  retrieval: AnswerResult | null
}

async function persist(client: PoolClient, p: PersistInput) {
  const { decision, contact, conversationId } = p
  let action: Action = decision.action
  let reply = decision.reply
  let reason = decision.reason
  let leadId: number | null = null
  let ticketId: number | null = null

  // Serialize turns within one conversation so two fast messages can't race each other.
  await client.query('SELECT id FROM conversations WHERE id = $1 FOR UPDATE', [conversationId])

  const userMsg = await client.query<{ id: number }>(
    "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'user', $2) RETURNING id",
    [conversationId, p.content],
  )

  if (decision.lead) {
    const l = decision.lead
    const res = await client.query<{ id: number }>(
      `INSERT INTO leads (contact_id, conversation_id, full_name, email, phone, program, years_exp, occupation, career_goal)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (contact_id, program) DO NOTHING
       RETURNING id`,
      [contact.id, conversationId, l.full_name, l.email, l.phone, l.program, l.years_exp, l.occupation, l.career_goal],
    )
    if (res.rows[0]) {
      leadId = res.rows[0].id
    } else {
      action = 'duplicate_lead'
      reply = templates.duplicateLead(contact, l.program)
      reason += '; database already had this lead, so none was created'
    }
  }

  await updateContact(client, contact.id, decision.contactUpdates)

  if (decision.ticket?.kind === 'create') {
    const t = decision.ticket
    // The partial unique index makes "one open ticket per issue per conversation" a database guarantee.
    const res = await client.query<{ id: number; inserted: boolean }>(
      `INSERT INTO tickets (contact_id, conversation_id, category, summary, details)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (conversation_id, category) WHERE status IN ('open', 'in_progress')
       DO UPDATE SET summary = EXCLUDED.summary,
                     details = tickets.details || E'\n' || EXCLUDED.details,
                     updated_at = NOW()
       RETURNING id, (xmax = 0) AS inserted`,
      [contact.id, conversationId, t.category, t.summary, t.details],
    )
    ticketId = res.rows[0].id
    if (!res.rows[0].inserted) {
      action = 'update_ticket'
      reply = templates.ticketUpdated(ticketId)
      reason += '; database already had an open ticket for this issue, so it was updated'
    }
    reply = reply.replace(TICKET_ID_TOKEN, String(ticketId))
  }

  if (decision.ticket?.kind === 'update') {
    const t = decision.ticket
    const res = await client.query<{ id: number }>(
      `UPDATE tickets SET summary = $1, details = details || E'\n' || $2, updated_at = NOW()
        WHERE id = $3 AND status IN ('open', 'in_progress') RETURNING id`,
      [t.summary, t.details, t.ticketId],
    )
    if (!res.rows[0]) throw new Error(`Ticket #${t.ticketId} is no longer open`)
    ticketId = res.rows[0].id
  }

  const cu = decision.conversationUpdates
  await client.query(
    `UPDATE conversations
        SET active_flow = CASE WHEN $2 THEN $3 ELSE active_flow END,
            clarify_asked = COALESCE($4, clarify_asked),
            updated_at = NOW()
      WHERE id = $1`,
    [conversationId, 'active_flow' in cu, cu.active_flow ?? null, cu.clarify_asked ?? null],
  )

  const botMsg = await client.query<{ id: number }>(
    "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'bot', $2) RETURNING id",
    [conversationId, reply],
  )

  const u = p.llm.understanding
  // Every LLM call this turn made: understanding, plus any program-answer/check calls.
  const usage = totalUsage([
    { model: p.llm.model, prompt_tokens: p.llm.promptTokens, output_tokens: p.llm.outputTokens },
    ...(p.retrieval?.trace.steps ?? []).map((s) => ({ model: s.model, prompt_tokens: s.prompt_tokens, output_tokens: s.output_tokens })),
  ])
  await client.query(
    `INSERT INTO bot_decisions
       (request_id, conversation_id, user_message_id, bot_message_id, intent, extracted, state_before,
        action, action_reason, reply_source, missing_fields, invalid_fields, lead_id, ticket_id,
        model, llm_prompt, llm_raw_response, llm_latency_ms, llm_attempts, prompt_tokens, output_tokens,
        total_latency_ms, error, retrieval, llm_calls, total_prompt_tokens, total_output_tokens, cost_usd)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
    [
      p.requestId, conversationId, userMsg.rows[0].id, botMsg.rows[0].id,
      u?.intent ?? null,
      u ? JSON.stringify({ question: u.question, lead_fields: u.lead_fields, issue: u.issue, recommendation: u.recommendation, goal_question: u.goal_question ?? null }) : null,
      JSON.stringify({
        active_flow: p.conversation.active_flow,
        clarify_asked: p.conversation.clarify_asked,
        on_file: {
          program: contact.interested_program, email: contact.email,
          years_exp: contact.years_exp, occupation: contact.occupation, career_goal: contact.career_goal, status: contact.status,
        },
        open_tickets: p.openTickets.map((t) => t.id),
        lead_programs: p.leadPrograms,
      }),
      action, reason, decision.replySource,
      JSON.stringify(decision.missingFields), JSON.stringify(decision.invalidFields),
      leadId, ticketId,
      p.llm.model, p.llm.prompt, p.llm.raw || null, p.llm.latencyMs, p.llm.attempts,
      p.llm.promptTokens, p.llm.outputTokens,
      Date.now() - p.started,
      p.llm.error ? `${p.llm.failure}: ${p.llm.error}` : null,
      p.retrieval ? JSON.stringify(p.retrieval.trace) : null,
      usage.calls, usage.prompt_tokens, usage.output_tokens, usage.cost_usd,
    ],
  )

  return { action, reply, leadId, ticketId }
}

const CONTACT_COLUMNS: (keyof ContactUpdates)[] = ['interested_program', 'email', 'years_exp', 'occupation', 'career_goal', 'status']

async function updateContact(client: PoolClient, contactId: number, updates: ContactUpdates) {
  const cols = CONTACT_COLUMNS.filter((c) => updates[c] !== undefined)
  if (cols.length === 0) return
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(', ')
  await client.query(
    `UPDATE contacts SET ${sets}, updated_at = NOW() WHERE id = $1`,
    [contactId, ...cols.map((c) => updates[c])],
  )
}
