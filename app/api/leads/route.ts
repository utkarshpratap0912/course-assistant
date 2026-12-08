import { NextResponse } from 'next/server'
import { query } from '@/lib/db'
import logger from '@/lib/logger'

export async function GET() {
  try {
    const { rows } = await query(
      `SELECT l.id, l.contact_id, l.conversation_id, l.full_name, l.email, l.phone, l.program,
              l.years_exp, l.occupation, l.career_goal, l.status, l.created_at, c.type AS contact_type
         FROM leads l JOIN contacts c ON c.id = l.contact_id
        ORDER BY l.created_at DESC`,
    )
    return NextResponse.json({ leads: rows })
  } catch (err) {
    logger.error({ err }, '[leads] GET failed')
    return NextResponse.json({ error: 'Failed to load leads' }, { status: 500 })
  }
}
