import { firstName, type Program, type TicketCategory } from './fields'

// The bot's first message in a new inbound chat. Pure and template-only: the
// greeting is decided by code from what we already know, never by the LLM.

export interface GreetingInput {
  name: string
  type: 'visitor' | 'learner'
  enrolledProgram: Program | null
  cohort: string | null
  interestedProgram: Program | null
  leadPrograms: Program[]
  // The contact's most recent earlier conversation, if any.
  previous: { activeFlow: 'lead' | 'ticket' | null; clarifyAsked: boolean } | null
  // Tickets still open for this contact, newest first.
  openTickets: { id: number; category: TicketCategory }[]
}

export interface Greeting {
  text: string
  kind: 'resume_lead' | 'resume_issue' | 'open_ticket' | 'returning' | 'new'
  reason: string
}

const ISSUE_LABEL: Record<TicketCategory, string> = {
  Login: 'login issue',
  Access: 'course access issue',
  Payment: 'payment issue',
  Recording: 'class recording issue',
  Enrollment: 'enrollment issue',
  Other: 'issue',
}

export function greeting(g: GreetingInput): Greeting {
  const first = firstName(g.name)
  const prev = g.previous

  // 1. Last chat stopped half-way through a sign-up.
  if (prev?.activeFlow === 'lead' && !(g.interestedProgram && g.leadPrograms.includes(g.interestedProgram))) {
    const what = g.interestedProgram ? `for the ${g.interestedProgram} program` : 'for one of our programs'
    return {
      kind: 'resume_lead',
      reason: 'Previous conversation ended in the middle of collecting lead details',
      text: `Welcome back, ${first}! Last time we were getting you signed up ${what}, but we didn't finish. Would you like to pick up where we left off, or is there something new I can help you with?`,
    }
  }

  // 2. Last chat stopped after we asked about a problem, before a ticket was raised.
  if (prev?.activeFlow === 'ticket' && prev.clarifyAsked) {
    return {
      kind: 'resume_issue',
      reason: 'Previous conversation ended while clarifying an issue, before a ticket was raised',
      text: `Welcome back, ${first}! Last time you mentioned a problem, but we didn't get to the bottom of it. Do you still need help with that, or is there something new I can help you with?`,
    }
  }

  // 3. A support ticket is still open.
  if (g.openTickets.length > 0) {
    const t = g.openTickets[0]
    const more = g.openTickets.length > 1 ? ` (and ${g.openTickets.length - 1} more)` : ''
    return {
      kind: 'open_ticket',
      reason: `Contact has ${g.openTickets.length} open ticket(s); latest #${t.id}`,
      text: `Welcome back, ${first}! Your ticket #${t.id} about your ${ISSUE_LABEL[t.category]}${more} is still open, and our support team is on it. Is there anything else I can help you with today?`,
    }
  }

  // 4. Has chatted before; nothing left hanging.
  if (prev) {
    const context = g.type === 'learner' && g.cohort
      ? ` Hope ${g.cohort} is going well.`
      : g.leadPrograms.length > 0
        ? ` Our admissions team has your details for ${g.leadPrograms.join(' and ')}.`
        : ''
    return {
      kind: 'returning',
      reason: 'Returning contact; previous conversation was not left mid-flow',
      text: `Welcome back, ${first}!${context} How can I help you today?`,
    }
  }

  // 5. First conversation.
  if (g.type === 'learner') {
    const cohort = g.cohort ? ` I can see you're in ${g.cohort}.` : ''
    return {
      kind: 'new',
      reason: 'First conversation with an enrolled learner',
      text: `Hi ${first}, welcome to Airtribe!${cohort} I can help with any issue you're facing or questions about our programs. How can I help you today?`,
    }
  }
  return {
    kind: 'new',
    reason: 'First conversation with a visitor',
    text: `Hi ${first}, welcome to Airtribe! I can answer any questions about our programs, or help you find the one that's the right fit for you. How can I help you today?`,
  }
}
