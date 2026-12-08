import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import logger from '@/lib/logger'

export async function GET() {
  try {
    const { rows } = await query(
      `SELECT t.id, t.conversation_id, t.category, t.summary, t.details, t.status, t.created_at, t.updated_at,
              c.name AS contact_name, c.phone AS contact_phone, c.type AS contact_type,
              c.enrolled_program, c.cohort
         FROM tickets t JOIN contacts c ON c.id = t.contact_id
        ORDER BY t.updated_at DESC`,
    )
    return NextResponse.json({ tickets: rows })
  } catch (err) {
    logger.error({ err }, '[tickets] GET failed')
    return NextResponse.json({ error: 'Failed to load tickets' }, { status: 500 })
  }
}
