import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { query } from '@/lib/db'
import logger from '@/lib/logger'
import { normalizePhone } from '@/lib/bot/fields'

const CONTACT_COLUMNS = `id, name, phone, type, status, enrolled_program, cohort, interested_program,
  email, years_exp, occupation, created_at, updated_at`

export async function GET() {
  try {
    const { rows } = await query(`SELECT ${CONTACT_COLUMNS} FROM contacts ORDER BY updated_at DESC`)
    return NextResponse.json({ contacts: rows })
  } catch (err) {
    logger.error({ err }, '[contacts] GET failed')
    return NextResponse.json({ error: 'Failed to load contacts' }, { status: 500 })
  }
}

const BodySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  phone: z.string().trim().min(1, 'Phone is required'),
})

// Opening a chat: find the contact by phone (their identity), or create them.
export async function POST(req: NextRequest) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
  }
  const phone = normalizePhone(parsed.data.phone)
  if (!phone.ok) {
    return NextResponse.json(
      { error: 'Please enter a valid phone number, e.g. 9876543210 or +919876543210' },
      { status: 400 },
    )
  }

  try {
    const { rows } = await query<{ id: number; inserted: boolean }>(
      `INSERT INTO contacts (name, phone) VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET updated_at = contacts.updated_at
       RETURNING ${CONTACT_COLUMNS}, (xmax = 0) AS inserted`,
      [parsed.data.name, phone.value],
    )
    const { inserted, ...contact } = rows[0]
    return NextResponse.json({ contact, created: inserted }, { status: inserted ? 201 : 200 })
  } catch (err) {
    logger.error({ err }, '[contacts] POST failed')
    return NextResponse.json({ error: 'Failed to open chat' }, { status: 500 })
  }
}
