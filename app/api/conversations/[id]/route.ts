import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import logger from '@/lib/logger'

// GET /api/conversations/:id: conversation + its contact, used to open a chat from a link.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Invalid conversation id' }, { status: 400 })

  try {
    const { rows } = await query(
      `SELECT row_to_json(c) AS conversation, row_to_json(co) AS contact
         FROM (SELECT id, contact_id, mode, active_flow, created_at, updated_at FROM conversations WHERE id = $1) c
         JOIN (SELECT id, name, phone, type, status, enrolled_program, cohort, interested_program,
                      email, years_exp, occupation FROM contacts) co ON co.id = c.contact_id`,
      [id],
    )
    if (!rows[0]) return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
    return NextResponse.json(rows[0])
  } catch (err) {
    logger.error({ err, id }, '[conversation] GET failed')
    return NextResponse.json({ error: 'Failed to load conversation' }, { status: 500 })
  }
}
