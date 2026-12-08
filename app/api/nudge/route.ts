import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { query, transaction } from '@/lib/db'
import logger from '@/lib/logger'
import { canNudge, missingLabel, nudgeMessage, nudgeStage, STAGE_LABEL, type NudgeContact } from '@/lib/nudge'

const BodySchema = z.object({ contact_id: z.number().int().positive() })

class NudgeBlocked extends Error {}

// Everything the nudge rules need about a visitor, in one query.
const NUDGE_CONTACT_SQL = `
  SELECT c.id, c.name, c.phone, c.status, c.interested_program, c.email, c.years_exp, c.occupation,
         (SELECT cv.id FROM conversations cv
           WHERE cv.contact_id = c.id AND cv.mode = 'outbound'
             AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = cv.id AND m.role = 'user')
           ORDER BY cv.created_at DESC LIMIT 1) AS unanswered_nudge_id,
         EXISTS (SELECT 1 FROM conversations cv WHERE cv.contact_id = c.id AND cv.active_flow = 'lead') AS signup_in_progress,
         (SELECT COUNT(*)::int FROM conversations cv WHERE cv.contact_id = c.id AND cv.mode = 'outbound') AS nudges_sent,
         (SELECT MAX(cv.created_at) FROM conversations cv WHERE cv.contact_id = c.id AND cv.mode = 'outbound') AS last_nudged_at
    FROM contacts c
   WHERE c.type = 'visitor'`

type Row = NudgeContact & { id: number; phone: string; last_nudged_at: string | null }

// GET /api/nudge: past visitors with where they are and the exact nudge they would get.
export async function GET() {
  try {
    const { rows } = await query<Row>(`${NUDGE_CONTACT_SQL} ORDER BY c.updated_at DESC`)
    const contacts = rows.map((c) => {
      const stage = nudgeStage(c)
      return {
        id: c.id, name: c.name, phone: c.phone, interested_program: c.interested_program,
        stage, stage_label: STAGE_LABEL[stage], missing: missingLabel(c),
        can_nudge: canNudge(stage), preview: canNudge(stage) ? nudgeMessage(c, stage) : null,
        nudges_sent: c.nudges_sent, last_nudged_at: c.last_nudged_at, unanswered_nudge_id: c.unanswered_nudge_id,
      }
    })
    return NextResponse.json({ contacts })
  } catch (err) {
    logger.error({ err }, '[nudge] GET failed')
    return NextResponse.json({ error: 'Failed to load contacts' }, { status: 500 })
  }
}

async function loadForNudge(client: PoolClient, contactId: number): Promise<Row | undefined> {
  // Row lock: a double-click can't send two nudges.
  await client.query('SELECT id FROM contacts WHERE id = $1 FOR UPDATE', [contactId])
  const { rows } = await client.query<Row>(`${NUDGE_CONTACT_SQL} AND c.id = $1`, [contactId])
  return rows[0]
}

// POST /api/nudge: the code decides who may be nudged and what it says; the LLM is not involved.
export async function POST(req: NextRequest) {
  const started = Date.now()
  const requestId = crypto.randomUUID()
  const parsed = BodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'contact_id is required' }, { status: 400 })
  const contactId = parsed.data.contact_id

  try {
    const result = await transaction(async (client) => {
      const contact = await loadForNudge(client, contactId)
      if (!contact) {
        const exists = await client.query('SELECT 1 FROM contacts WHERE id = $1', [contactId])
        throw new NudgeBlocked(exists.rows[0] ? 'Enrolled learners are not nudged.' : 'Contact not found')
      }
      const stage = nudgeStage(contact)
      if (stage === 'opted_out') throw new NudgeBlocked('This contact asked not to be contacted, so they cannot be nudged again.')
      if (stage === 'lead') throw new NudgeBlocked('This contact is already a lead.')
      if (stage === 'awaiting_reply') {
        throw new NudgeBlocked(`Already nudged and still waiting for a reply (conversation #${contact.unanswered_nudge_id}).`)
      }

      const message = nudgeMessage(contact, stage)
      // Someone mid sign-up continues it: their reply with details goes straight into the lead flow.
      const conv = await client.query<{ id: number }>(
        "INSERT INTO conversations (contact_id, mode, active_flow) VALUES ($1, 'outbound', $2) RETURNING id",
        [contactId, stage === 'details_pending' ? 'lead' : null],
      )
      const conversationId = conv.rows[0].id
      const msg = await client.query<{ id: number }>(
        "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'bot', $2) RETURNING id",
        [conversationId, message],
      )
      const missing = missingLabel(contact)
      await client.query(
        `INSERT INTO bot_decisions (request_id, conversation_id, bot_message_id, action, action_reason, reply_source, total_latency_ms)
         VALUES ($1, $2, $3, 'nudge_sent', $4, 'template', $5)`,
        [requestId, conversationId, msg.rows[0].id,
         `Admin nudge; stage: ${STAGE_LABEL[stage]}${contact.interested_program ? `; interested in ${contact.interested_program}` : ''}${stage === 'details_pending' ? `; asking for: ${missing}` : ''}`,
         Date.now() - started],
      )
      return { conversationId, message, stage }
    })

    logger.info({ requestId, contactId, conversationId: result.conversationId, stage: result.stage }, 'Outbound nudge sent')
    return NextResponse.json({ conversation_id: result.conversationId, message: result.message, stage: result.stage }, { status: 201 })
  } catch (err) {
    if (err instanceof NudgeBlocked) {
      logger.info({ requestId, contactId, reason: err.message }, 'Nudge blocked by rule')
      return NextResponse.json({ error: err.message }, { status: err.message === 'Contact not found' ? 404 : 409 })
    }
    logger.error({ err, requestId, contactId }, '[nudge] failed')
    return NextResponse.json({ error: 'Failed to send nudge' }, { status: 500 })
  }
}
