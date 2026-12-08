import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { query, transaction } from '@/lib/db'
import logger from '@/lib/logger'
import { greeting } from '@/lib/bot/greeting'
import type { Program, TicketCategory } from '@/lib/bot/fields'

// GET /api/conversations?contact_id=1
export async function GET(req: NextRequest) {
  const contactId = Number(req.nextUrl.searchParams.get('contact_id'))
  if (!Number.isInteger(contactId) || contactId <= 0) {
    return NextResponse.json({ error: 'contact_id is required' }, { status: 400 })
  }

  try {
    const { rows } = await query(
      // Besides the last message, each row carries what happened in the conversation
      // (tickets, leads, program questions, first message) so the UI can name it.
      `SELECT c.id, c.contact_id, c.mode, c.active_flow, c.created_at, c.updated_at,
              (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at, m.id LIMIT 1) AS first_user_message,
              (SELECT json_agg(json_build_object('id', t.id, 'category', t.category, 'status', t.status) ORDER BY t.id)
                 FROM tickets t WHERE t.conversation_id = c.id) AS tickets,
              (SELECT json_agg(l.program ORDER BY l.id) FROM leads l WHERE l.conversation_id = c.id) AS lead_programs,
              (SELECT json_agg(DISTINCT p) FROM bot_decisions d,
                      jsonb_array_elements_text(COALESCE(d.extracted->'question'->'programs', '[]'::jsonb)) p
                WHERE d.conversation_id = c.id) AS asked_programs,
              EXISTS (SELECT 1 FROM bot_decisions d WHERE d.conversation_id = c.id
                         AND d.extracted->'question'->>'asked' IS NOT NULL) AS asked_any,
              CASE WHEN c.mode = 'outbound' THEN co.interested_program END AS nudge_program
         FROM conversations c JOIN contacts co ON co.id = c.contact_id
        WHERE c.contact_id = $1
        ORDER BY c.updated_at DESC`,
      [contactId],
    )
    return NextResponse.json({ conversations: rows })
  } catch (err) {
    logger.error({ err }, '[conversations] GET failed')
    return NextResponse.json({ error: 'Failed to load conversations' }, { status: 500 })
  }
}

const BodySchema = z.object({ contact_id: z.number().int().positive() })

class ContactNotFound extends Error {}

// POST /api/conversations: start a new inbound chat with a code-chosen greeting.
// Conversation, greeting message and its decision log are saved in one transaction.
// Outbound chats are only created by /api/nudge.
export async function POST(req: NextRequest) {
  const started = Date.now()
  const requestId = crypto.randomUUID()
  const parsed = BodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'contact_id is required' }, { status: 400 })
  const contactId = parsed.data.contact_id

  try {
    const result = await transaction(async (client) => {
      const { rows: contacts } = await client.query<{
        name: string; type: 'visitor' | 'learner'; enrolled_program: Program | null; cohort: string | null
        interested_program: Program | null
      }>(
        'SELECT name, type, enrolled_program, cohort, interested_program FROM contacts WHERE id = $1',
        [contactId],
      )
      const contact = contacts[0]
      if (!contact) throw new ContactNotFound()

      const prev = await client.query<{ active_flow: 'lead' | 'ticket' | null; clarify_asked: boolean }>(
        `SELECT active_flow, clarify_asked FROM conversations
          WHERE contact_id = $1 ORDER BY updated_at DESC, id DESC LIMIT 1`,
        [contactId],
      )
      const tickets = await client.query<{ id: number; category: TicketCategory }>(
        `SELECT t.id, t.category FROM tickets t JOIN conversations c ON c.id = t.conversation_id
          WHERE c.contact_id = $1 AND t.status IN ('open', 'in_progress') ORDER BY t.id DESC`,
        [contactId],
      )
      const leads = await client.query<{ program: Program }>('SELECT program FROM leads WHERE contact_id = $1', [contactId])

      const g = greeting({
        name: contact.name,
        type: contact.type,
        enrolledProgram: contact.enrolled_program,
        cohort: contact.cohort,
        interestedProgram: contact.interested_program,
        leadPrograms: leads.rows.map((r) => r.program),
        previous: prev.rows[0] ? { activeFlow: prev.rows[0].active_flow, clarifyAsked: prev.rows[0].clarify_asked } : null,
        openTickets: tickets.rows,
      })

      const { rows: convs } = await client.query(
        `INSERT INTO conversations (contact_id, mode) VALUES ($1, 'inbound')
         RETURNING id, contact_id, mode, active_flow, created_at, updated_at`,
        [contactId],
      )
      const conversation = convs[0]
      const msg = await client.query<{ id: number }>(
        "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'bot', $2) RETURNING id",
        [conversation.id, g.text],
      )
      await client.query(
        `INSERT INTO bot_decisions (request_id, conversation_id, bot_message_id, action, action_reason, reply_source, total_latency_ms)
         VALUES ($1, $2, $3, 'greeting', $4, 'template', $5)`,
        [requestId, conversation.id, msg.rows[0].id, `${g.kind}: ${g.reason}`, Date.now() - started],
      )
      return { conversation, greeting: g }
    })

    logger.info({ requestId, contactId, conversationId: result.conversation.id, greeting: result.greeting.kind }, 'Conversation started')
    return NextResponse.json(
      { conversation: { ...result.conversation, last_message: result.greeting.text, message_count: 1 } },
      { status: 201 },
    )
  } catch (err) {
    if (err instanceof ContactNotFound) return NextResponse.json({ error: 'Contact not found' }, { status: 404 })
    logger.error({ err, requestId, contactId }, '[conversations] POST failed')
    return NextResponse.json({ error: 'Failed to start conversation' }, { status: 500 })
  }
}
