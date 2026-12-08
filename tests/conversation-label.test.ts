import { describe, expect, it } from 'vitest'
import { chatTime, conversationLabel } from '@/lib/conversation-label'

describe('conversationLabel', () => {
  it('names a chat after its ticket, with open/resolved status', () => {
    expect(conversationLabel({ mode: 'inbound', tickets: [{ id: 3, category: 'Login', status: 'open' }] }))
      .toEqual({ kind: 'ticket', title: 'Login issue · #3', status: { text: 'Open', tone: 'open' } })
    expect(conversationLabel({
      mode: 'inbound',
      tickets: [{ id: 3, category: 'Login', status: 'resolved' }, { id: 5, category: 'Payment', status: 'closed' }],
    })).toMatchObject({ title: 'Payment issue · #5 +1', status: { text: 'Resolved' } })
  })

  it('names a chat that produced a lead after the program', () => {
    expect(conversationLabel({ mode: 'inbound', lead_programs: ['Data Analytics'], asked_programs: ['Data Analytics'] }))
      .toMatchObject({ kind: 'lead', title: 'Signed up · Data Analytics' })
  })

  it('shows whether a nudge got a reply', () => {
    expect(conversationLabel({ mode: 'outbound', nudge_program: 'Data Analytics' }))
      .toMatchObject({ kind: 'nudge', title: 'Nudge · Data Analytics', status: { text: 'No reply yet' } })
    expect(conversationLabel({ mode: 'outbound', nudge_program: 'Data Analytics', first_user_message: 'yes' }))
      .toMatchObject({ status: { text: 'Replied' } })
  })

  it('names a browsing chat after the programs asked about', () => {
    expect(conversationLabel({ mode: 'inbound', asked_programs: ['Product Management', 'Generative AI'], first_user_message: 'hi' }))
      .toMatchObject({ kind: 'question', title: 'Asked about Product Management & Generative AI' })
    expect(conversationLabel({ mode: 'inbound', asked_programs: [], asked_any: true }))
      .toMatchObject({ title: 'Asked about programs' })
  })

  it('falls back to the first message, then "New chat"', () => {
    expect(conversationLabel({ mode: 'inbound', first_user_message: 'Hey, quick one about something completely unrelated to programs' }).title)
      .toBe('“Hey, quick one about something completely…”')
    expect(conversationLabel({ mode: 'inbound' })).toEqual({ kind: 'new', title: 'New chat' })
  })
})

describe('chatTime', () => {
  const now = new Date(2026, 11, 8, 17, 0)
  it('shows the time today, "Yesterday", a weekday this week, else the date', () => {
    expect(chatTime(new Date(2026, 11, 8, 16, 25).toISOString(), now)).toMatch(/4:25/)
    expect(chatTime(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe('Yesterday')
    expect(chatTime(new Date(2026, 11, 4, 9, 0).toISOString(), now)).toMatch(/^[A-Z][a-z]{2}/)
    expect(chatTime(new Date(2026, 10, 20, 9, 0).toISOString(), now)).toMatch(/20/)
  })
})
