// Names a conversation by what happened in it, instead of a database id.
// Pure and deterministic: built from facts the database already has (tickets, leads,
// nudges, program questions, the first message), so it is instant and never made up.

export interface LabelInput {
  mode: 'inbound' | 'outbound'
  first_user_message?: string | null
  tickets?: { id: number; category: string; status: string }[] | null
  lead_programs?: string[] | null
  asked_programs?: string[] | null   // programs their questions were about
  asked_any?: boolean | null         // asked about programs at all
  nudge_program?: string | null      // the program the nudge was about
}

export type LabelKind = 'ticket' | 'lead' | 'nudge' | 'question' | 'chat' | 'new'

export interface Label {
  kind: LabelKind
  title: string
  status?: { text: string; tone: 'open' | 'done' | 'waiting' }
}

const ISSUE: Record<string, string> = {
  Login: 'Login issue',
  Access: 'Course access issue',
  Payment: 'Payment issue',
  Recording: 'Recording issue',
  Enrollment: 'Enrollment issue',
  Other: 'Support issue',
}

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} & ${xs[xs.length - 1]}` : xs[0])

function quote(text: string, max = 42): string {
  const t = text.trim().replace(/\s+/g, ' ')
  return `“${t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t}”`
}

export function conversationLabel(c: LabelInput): Label {
  const tickets = c.tickets ?? []
  if (tickets.length > 0) {
    const t = tickets[tickets.length - 1]
    const more = tickets.length > 1 ? ` +${tickets.length - 1}` : ''
    const open = tickets.some((x) => x.status === 'open' || x.status === 'in_progress')
    return {
      kind: 'ticket',
      title: `${ISSUE[t.category] ?? 'Support issue'} · #${t.id}${more}`,
      status: open ? { text: 'Open', tone: 'open' } : { text: 'Resolved', tone: 'done' },
    }
  }

  const leads = c.lead_programs ?? []
  if (leads.length > 0) return { kind: 'lead', title: `Signed up · ${list(leads)}`, status: { text: 'Lead', tone: 'done' } }

  if (c.mode === 'outbound') {
    const replied = Boolean(c.first_user_message)
    return {
      kind: 'nudge',
      title: c.nudge_program ? `Nudge · ${c.nudge_program}` : 'Nudge',
      status: replied ? { text: 'Replied', tone: 'done' } : { text: 'No reply yet', tone: 'waiting' },
    }
  }

  const asked = c.asked_programs ?? []
  if (asked.length > 0) return { kind: 'question', title: `Asked about ${list(asked)}` }
  if (c.asked_any) return { kind: 'question', title: 'Asked about programs' }

  if (c.first_user_message) return { kind: 'chat', title: quote(c.first_user_message) }
  return { kind: 'new', title: 'New chat' }
}

// WhatsApp-style: time today, "Yesterday", weekday within a week, else "8 Dec".
export function chatTime(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(now) - day(d)) / 86_400_000)
  if (days <= 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days < 7) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
