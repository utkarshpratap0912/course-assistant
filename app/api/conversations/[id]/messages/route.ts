import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import logger from '@/lib/logger'

// GET /api/conversations/:id/messages: all messages plus the bot's decision for each turn.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Invalid conversation id' }, { status: 400 })

  try {
    const [messages, decisions] = await Promise.all([
      query('SELECT id, role, content, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at, id', [id]),
      query(
        `SELECT d.id, d.request_id, d.user_message_id, d.bot_message_id, d.intent, d.extracted, d.state_before,
                d.action, d.action_reason, d.reply_source, d.missing_fields, d.invalid_fields,
                d.lead_id, d.ticket_id, d.model, d.llm_raw_response, d.llm_latency_ms, d.llm_attempts,
                d.prompt_tokens, d.output_tokens, d.total_latency_ms, d.error, d.retrieval, d.created_at,
                d.llm_calls, d.total_prompt_tokens, d.total_output_tokens, d.cost_usd,
                m.content AS user_message
           FROM bot_decisions d
           LEFT JOIN messages m ON m.id = d.user_message_id
          WHERE d.conversation_id = $1
          ORDER BY d.created_at, d.id`,
        [id],
      ),
    ])
    return NextResponse.json({ messages: messages.rows, decisions: decisions.rows })
  } catch (err) {
    logger.error({ err, id }, '[messages] GET failed')
    return NextResponse.json({ error: 'Failed to load messages' }, { status: 500 })
  }
}
