import { describe, expect, it } from 'vitest'
import { decide, offeredIn, TICKET_ID_TOKEN, type DecideInput } from '@/lib/bot/decide'
import type { ContactState, Understanding } from '@/lib/bot/types'

const visitor: ContactState = {
  id: 1, name: 'Meera Shah', phone: '+919000000001', type: 'visitor', status: 'active',
  enrolled_program: null, cohort: null, interested_program: null, email: null, years_exp: null, occupation: null,
  career_goal: null,
}
const learner: ContactState = {
  ...visitor, id: 2, name: 'Priya Sharma', type: 'learner', enrolled_program: 'Product Management', cohort: 'PM Cohort 12',
}

function u(partial: Partial<Understanding>): Understanding {
  return { intent: 'other', question: { asked: null, programs: [] }, lead_fields: {}, issue: {}, recommendation: {}, status_check: null, wants_call: null, reply: 'Sure!', ...partial }
}

function input(overrides: Partial<DecideInput>): DecideInput {
  return {
    contact: visitor,
    conversation: { id: 10, mode: 'inbound', active_flow: null, clarify_asked: false },
    openTickets: [],
    leadPrograms: [],
    userMessage: 'hi',
    understanding: u({}),
    ...overrides,
  }
}

describe('lead flow', () => {
  it('without a program, asks about their background first (not "which program")', () => {
    const d = decide(input({ understanding: u({ intent: 'lead', reply: 'Happy to help!' }) }))
    expect(d.action).toBe('collect_lead')
    expect(d.missingFields).toEqual(['program', 'email', 'years_exp', 'occupation'])
    expect(d.reply).toContain('To suggest the program that fits you best')
    expect(d.reply).toContain('current role')
    expect(d.reply).toContain('experience')
    expect(d.reply).not.toContain('which program')
    expect(d.reply).not.toContain('email')
  })

  it('never mixes the program question into background questions', () => {
    const contact = { ...visitor, occupation: 'AI engineer' }
    const d = decide(input({ contact, understanding: u({ intent: 'lead' }) }))
    expect(d.reply).toContain('years of work experience')
    expect(d.reply).not.toContain('which program')
  })

  it('asks about their career goal once the background is known', () => {
    const d = decide(input({
      understanding: u({
        intent: 'lead',
        lead_fields: { occupation: 'AI engineer', years_exp: 2 },
        goal_question: 'Do you want to go deeper into AI engineering, or move towards product or business?',
        recommendation: { program: 'Backend Engineering', reason: 'ignored without a goal' },
        reply: 'Thanks, Meera!',
      }),
    }))
    expect(d.action).toBe('ask_goal')
    expect(d.reply).toBe('Thanks, Meera! Do you want to go deeper into AI engineering, or move towards product or business?')
    expect(d.contactUpdates).toMatchObject({ occupation: 'AI engineer', years_exp: 2 })
    expect(d.contactUpdates.interested_program).toBeUndefined()
  })

  it('uses a fixed goal question when the LLM gives none', () => {
    const contact = { ...visitor, occupation: 'AI engineer', years_exp: 2 }
    const d = decide(input({ contact, understanding: u({ intent: 'lead' }) }))
    expect(d.action).toBe('ask_goal')
    expect(d.reply).toContain('go deeper in your current field')
  })

  it('recommends with a reason and asks to confirm, without saving the program', () => {
    const contact = { ...visitor, occupation: 'AI engineer', years_exp: 2 }
    const d = decide(input({
      contact,
      understanding: u({
        intent: 'lead',
        lead_fields: { career_goal: 'go deeper in AI engineering' },
        recommendation: { program: 'Backend Engineering', reason: 'Meera, Backend Engineering fits your AI work: you will learn to ship models as scalable services.' },
      }),
    }))
    expect(d.action).toBe('recommend_program')
    expect(d.reply).toBe(
      'Meera, Backend Engineering fits your AI work: you will learn to ship models as scalable services.\n\n' +
      'Would you like to know more about the program in detail, or do you have any questions so far? ' +
      "Whenever you're ready, I can get you started with the Backend Engineering program.",
    )
    expect(d.reply).not.toMatch(/would you prefer/)
    // Replying with details next counts as choosing the recommended program.
    expect(offeredIn(d.reply)).toBe('Backend Engineering')
    expect(d.contactUpdates).toEqual({ career_goal: 'go deeper in AI engineering' })
  })

  it('ignores a recommendation for a program they already have a lead for', () => {
    const contact = { ...visitor, occupation: 'AI engineer', years_exp: 2, career_goal: 'grow in AI' }
    const d = decide(input({
      contact,
      leadPrograms: ['Backend Engineering'],
      understanding: u({ intent: 'lead', recommendation: { program: 'Backend Engineering', reason: 'x' } }),
    }))
    expect(d.action).toBe('collect_lead')
    expect(d.reply).toContain('which program')
  })

  it('asks for the email once they pick a program', () => {
    const contact = { ...visitor, occupation: 'AI engineer', years_exp: 2, career_goal: 'grow in AI' }
    const d = decide(input({ contact, understanding: u({ intent: 'lead', lead_fields: { program: 'Backend Engineering' } }) }))
    expect(d.action).toBe('collect_lead')
    expect(d.missingFields).toEqual(['email'])
    expect(d.reply).toMatch(/email/)
  })

  it('never asks again for a detail already on file', () => {
    const contact = { ...visitor, interested_program: 'Product Management' as const, email: 'meera@example.com' }
    const d = decide(input({ contact, understanding: u({ intent: 'lead', reply: 'Great. What is your email?' }) }))
    expect(d.missingFields).toEqual(['years_exp', 'occupation'])
    expect(d.reply).not.toMatch(/email/i) // the LLM's own question was dropped
  })

  it('saves valid details and re-asks an invalid email without saving it', () => {
    const d = decide(input({
      understanding: u({ intent: 'lead', lead_fields: { program: 'PM', email: 'notanemail' } }),
    }))
    expect(d.action).toBe('collect_lead')
    expect(d.invalidFields).toEqual(['email'])
    expect(d.contactUpdates).toEqual({ interested_program: 'Product Management' })
    expect(d.reply).toMatch(/email/i)
  })

  it('creates the lead only when all details are valid, using the contact phone and name', () => {
    const contact = { ...visitor, interested_program: 'Product Management' as const, email: 'meera@example.com' }
    const d = decide(input({
      contact,
      conversation: { id: 10, mode: 'inbound', active_flow: 'lead', clarify_asked: false },
      understanding: u({ intent: 'other', lead_fields: { years_exp: '5 years', occupation: 'PM at Flipkart' } }),
    }))
    expect(d.action).toBe('create_lead')
    expect(d.lead).toEqual({
      full_name: 'Meera Shah', phone: '+919000000001', email: 'meera@example.com',
      program: 'Product Management', years_exp: 5, occupation: 'PM at Flipkart', career_goal: null,
    })
    expect(d.contactUpdates.status).toBe('converted')
  })

  it('does not create a second lead for the same program', () => {
    const d = decide(input({
      leadPrograms: ['Product Management'],
      understanding: u({ intent: 'lead', lead_fields: { program: 'product management' } }),
    }))
    expect(d.action).toBe('duplicate_lead')
    expect(d.lead).toBeUndefined()
  })

  it('after the lead exists, a follow-up question is answered without repeating "already on our list"', () => {
    const contact = { ...visitor, interested_program: 'Data Analytics' as const }
    const d = decide(input({
      contact,
      leadPrograms: ['Data Analytics'],
      understanding: u({ intent: 'lead', lead_fields: { years_exp: 3 }, question: { asked: 'Is it for experienced people?', programs: ['Data Analytics'] } }),
      programAnswer: 'Yes, with 3 years you will find parts 1-3 a refresher.',
    }))
    expect(d.action).toBe('answer_question')
    expect(d.reply).toBe('Yes, with 3 years you will find parts 1-3 a refresher.')
    expect(d.reply).not.toMatch(/already on our list/)
  })

  it('after the lead exists, a comment without a question gets a normal reply, not the duplicate message', () => {
    const contact = { ...visitor, interested_program: 'Data Analytics' as const }
    const d = decide(input({ contact, leadPrograms: ['Data Analytics'], understanding: u({ intent: 'lead', reply: 'Thanks, Meera!' }) }))
    expect(d).toMatchObject({ action: 'reply', reply: 'Thanks, Meera!' })
  })

  it('treats 0 years (fresher) as a valid answer', () => {
    const contact = { ...visitor, interested_program: 'Data Analytics' as const, email: 'a@b.co', occupation: 'Final-year student' }
    const d = decide(input({ contact, understanding: u({ intent: 'lead', lead_fields: { years_exp: 0 } }) }))
    expect(d.action).toBe('create_lead')
    expect(d.lead?.years_exp).toBe(0)
  })
})

describe('program questions', () => {
  const ANSWER = 'Data Analytics covers SQL, Tableau and Python. Our admissions team shares the fees.'

  it('answers a pure question with the database answer', () => {
    const d = decide(input({
      understanding: u({ intent: 'other', question: { asked: 'What programs do you offer?', programs: [] } }),
      programAnswer: ANSWER,
    }))
    expect(d).toMatchObject({ action: 'answer_question', reply: ANSWER, replySource: 'retrieval', contactUpdates: {} })
  })

  it('answers first, then offers the one program they asked about (no "to suggest" questions)', () => {
    const d = decide(input({
      understanding: u({ intent: 'lead', question: { asked: 'Fees and details of Data Analytics?', programs: ['Data Analytics'] } }),
      programAnswer: ANSWER,
    }))
    expect(d.action).toBe('answer_question')
    expect(d.reply).toBe(`${ANSWER}\n\nWould you like me to get you started with the Data Analytics program?`)
    expect(d.contactUpdates.interested_program).toBeUndefined()
  })

  it('answers first, then asks the next missing detail when they are already signing up', () => {
    const contact = { ...visitor, interested_program: 'Data Analytics' as const }
    const d = decide(input({
      contact,
      conversation: { id: 10, mode: 'inbound', active_flow: 'lead', clarify_asked: false },
      understanding: u({ intent: 'lead', question: { asked: 'What is the fee?', programs: ['Data Analytics'] } }),
      programAnswer: ANSWER,
    }))
    expect(d.reply.startsWith(`${ANSWER}\n\n`)).toBe(true)
    expect(d.reply).toMatch(/email/)
    expect(d.replySource).toBe('retrieval+template')
  })

  it('keeps the answer in front of a template reply, e.g. when the lead completes', () => {
    const contact = { ...visitor, interested_program: 'Data Analytics' as const, email: 'a@b.co', years_exp: 3 }
    const d = decide(input({
      contact,
      understanding: u({ intent: 'lead', lead_fields: { occupation: 'Junior data analyst' } }),
      programAnswer: ANSWER,
    }))
    expect(d.action).toBe('create_lead')
    expect(d.reply).toMatch(new RegExp(`^${ANSWER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n\\nYou're all set`))
  })
})

describe('opting back in', () => {
  const optedOut = { ...visitor, status: 'not_interested' as const }

  it('marks an opted-out contact active again when they come back to sign up', () => {
    const d = decide(input({ contact: optedOut, understanding: u({ intent: 'lead', lead_fields: { program: 'Backend Engineering' } }) }))
    expect(d.action).toBe('collect_lead')
    expect(d.contactUpdates.status).toBe('active')
  })

  it('does not reactivate them for a passing question', () => {
    const d = decide(input({
      contact: { ...optedOut, interested_program: 'Product Management' as const },
      understanding: u({ intent: 'lead', question: { asked: 'What is the fee?', programs: ['Product Management'] } }),
      programAnswer: 'It is ₹1,75,000.',
    }))
    expect(d.action).toBe('answer_question')
    expect(d.contactUpdates.status).toBeUndefined()
  })
})

describe('accepting an offer', () => {
  it('reads the offered program back from our last message', () => {
    expect(offeredIn('Some answer.\n\nWould you like me to get you started with the Product Management program?')).toBe('Product Management')
    expect(offeredIn('Hi there, how can I help?')).toBeNull()
  })

  it('treats replying with details after "get you started with X?" as choosing X', () => {
    const d = decide(input({
      offeredProgram: 'Product Management',
      understanding: u({ intent: 'lead', lead_fields: { occupation: 'Software engineer at Acme', years_exp: 4 } }),
    }))
    expect(d.contactUpdates.interested_program).toBe('Product Management')
    expect(d.action).toBe('collect_lead')
    expect(d.reply).toMatch(/email/)
  })

  it('does not pick the offered program when they only chat', () => {
    const d = decide(input({ offeredProgram: 'Product Management', understanding: u({ intent: 'lead' }) }))
    expect(d.contactUpdates.interested_program).toBeUndefined()
  })
})

describe('asking for a call', () => {
  it('after an offer: passes them to the team for that program and asks only what sales needs', () => {
    const d = decide(input({
      offeredProgram: 'Product Management',
      understanding: u({ intent: 'lead', wants_call: true }),
      userMessage: 'I want to speak with the team first on a call',
    }))
    expect(d.action).toBe('collect_lead')
    expect(d.contactUpdates.interested_program).toBe('Product Management')
    expect(d.reply).toMatch(/give you a call about the Product Management program\. Could you share your email/)
    expect(d.reply).not.toMatch(/suggest the program/)
  })

  it('with no program known: asks which program to discuss, not their background', () => {
    const d = decide(input({ understanding: u({ intent: 'other', wants_call: true }) }))
    expect(d.action).toBe('collect_lead')
    expect(d.reply).toMatch(/Which program would you like to talk to them about: Product Management, Backend Engineering, Generative AI or Data Analytics\?$/)
  })

  it('creates the lead straight away when everything is already on file', () => {
    const d = decide(input({
      contact: { ...visitor, interested_program: 'Data Analytics' as const, email: 'a@b.co', years_exp: 2, occupation: 'Analyst' },
      understanding: u({ intent: 'lead', wants_call: true }),
    }))
    expect(d.action).toBe('create_lead')
  })

  it('tells an existing lead the team already has their details', () => {
    const d = decide(input({
      contact: { ...visitor, interested_program: 'Data Analytics' as const },
      leadPrograms: ['Data Analytics'],
      understanding: u({ intent: 'lead', wants_call: true }),
    }))
    expect(d.reply).toMatch(/already has your details for Data Analytics/)
    expect(d.lead).toBeUndefined()
  })
})

describe('asking about career goals', () => {
  it('does not thank them twice when the tailored question has its own thanks', () => {
    const d = decide(input({
      contact: { ...visitor, occupation: 'Software engineer', years_exp: 4 },
      understanding: u({
        intent: 'lead', reply: 'Thanks for sharing your background, Leela!',
        goal_question: 'Thanks for sharing that, Leela! Are you looking to move into product management or go deeper into backend?',
      }),
    }))
    expect(d.action).toBe('ask_goal')
    expect(d.reply.match(/Thanks/g)).toHaveLength(1)
  })
})

describe('questions after a nudge', () => {
  it('answers and offers the program on file instead of asking for details', () => {
    const d = decide(input({
      contact: { ...visitor, interested_program: 'Data Analytics' as const },
      conversation: { id: 10, mode: 'outbound', active_flow: null, clarify_asked: false },
      understanding: u({ intent: 'lead', question: { asked: 'Is there a certificate?', programs: ['Data Analytics'] } }),
      programAnswer: 'Yes, you get a certificate.',
    }))
    expect(d.action).toBe('answer_question')
    expect(d.reply).toBe('Yes, you get a certificate.\n\nWould you like me to get you started with the Data Analytics program?')
    expect(d.missingFields).toEqual([])
  })

  it('keeps collecting when they are already signing up', () => {
    const d = decide(input({
      contact: { ...visitor, interested_program: 'Data Analytics' as const },
      conversation: { id: 10, mode: 'outbound', active_flow: 'lead', clarify_asked: false },
      understanding: u({ intent: 'lead', question: { asked: 'Is there a certificate?', programs: ['Data Analytics'] } }),
      programAnswer: 'Yes, you get a certificate.',
    }))
    expect(d.action).toBe('collect_lead')
    expect(d.reply).toMatch(/^Yes, you get a certificate\.\n\n/)
  })
})

describe('ticket flow', () => {
  const ticketInput = (o: Partial<DecideInput>) => input({ contact: learner, ...o })

  it('asks one clarifying question for a vague issue', () => {
    const d = decide(ticketInput({
      understanding: u({ intent: 'ticket', issue: { is_specific: false }, reply: 'What exactly is not working?' }),
    }))
    expect(d.action).toBe('clarify_issue')
    expect(d.conversationUpdates.clarify_asked).toBe(true)
    expect(d.ticket).toBeUndefined()
  })

  it('files the ticket anyway after one clarification, even if still vague', () => {
    const d = decide(ticketInput({
      conversation: { id: 10, mode: 'inbound', active_flow: 'ticket', clarify_asked: true },
      understanding: u({ intent: 'ticket', issue: { is_specific: false } }),
      userMessage: 'the website thing',
    }))
    expect(d.action).toBe('create_ticket')
  })

  it('creates a categorised ticket and includes the ticket id placeholder in the reply', () => {
    const d = decide(ticketInput({
      understanding: u({ intent: 'ticket', issue: { is_specific: true, category: 'Recording', summary: 'Missing recording' } }),
    }))
    expect(d.action).toBe('create_ticket')
    expect(d.ticket).toMatchObject({ kind: 'create', category: 'Recording', summary: 'Missing recording' })
    expect(d.reply).toContain(TICKET_ID_TOKEN)
  })

  it('updates the open ticket when more context arrives, instead of creating another', () => {
    const d = decide(ticketInput({
      openTickets: [{ id: 7, category: 'Recording', summary: 'Missing recording' }],
      understanding: u({ intent: 'ticket', issue: { is_specific: true, category: 'Other', is_new_issue: false } }),
      userMessage: 'It was the Dec 6 system design session',
    }))
    expect(d.action).toBe('update_ticket')
    expect(d.ticket).toMatchObject({ kind: 'update', ticketId: 7 })
    expect(d.reply).toContain('#7')
  })

  it('opens a new ticket for a clearly different issue in the same conversation', () => {
    const d = decide(ticketInput({
      openTickets: [{ id: 7, category: 'Recording', summary: 'Missing recording' }],
      understanding: u({ intent: 'ticket', issue: { is_specific: true, category: 'Payment', is_new_issue: true } }),
    }))
    expect(d.action).toBe('create_ticket')
    expect(d.ticket).toMatchObject({ kind: 'create', category: 'Payment' })
  })

  const ticket = { id: 10007919, category: 'Login' as const, summary: 'Cannot access the program', status: 'open' as const }

  it('reports the open ticket status for "any update?" and leaves the ticket untouched', () => {
    const d = decide(ticketInput({
      openTickets: [ticket],
      understanding: u({ intent: 'ticket', status_check: 'ticket', issue: { is_specific: true, category: 'Login', is_new_issue: false } }),
      userMessage: 'any update on the ticket so far?',
    }))
    expect(d.action).toBe('status_update')
    expect(d.ticket).toBeUndefined()
    expect(d.reply).toContain('#10007919')
    expect(d.reply).toContain('still open')
    expect(d.reply).not.toMatch(/added that/)
  })

  it('finds a ticket raised in an earlier chat', () => {
    const d = decide(ticketInput({
      openTickets: [],
      contactTickets: [ticket],
      understanding: u({ intent: 'ticket', status_check: 'ticket' }),
    }))
    expect(d.reply).toContain('#10007919')
  })

  it('says so when asked for an update with no open ticket', () => {
    const d = decide(ticketInput({ understanding: u({ intent: 'ticket', status_check: 'ticket' }) }))
    expect(d.action).toBe('status_update')
    expect(d.reply).toMatch(/don't see an open ticket/)
  })

  it('answers "status of my application" from the leads, not the tickets', () => {
    const signedUp = decide(input({ leadPrograms: ['Backend Engineering'], understanding: u({ intent: 'lead', status_check: 'signup' }) }))
    expect(signedUp.reply).toMatch(/signed up for Backend Engineering/)
    const halfway = decide(input({
      contact: { ...visitor, interested_program: 'Product Management' as const, occupation: 'Software engineer', years_exp: 4 },
      understanding: u({ intent: 'lead', status_check: 'signup' }),
    }))
    expect(halfway.reply).toMatch(/^You're almost there, .+ Product Management sign-up isn't complete yet.+email/)
    expect(halfway.conversationUpdates.active_flow).toBe('lead')
    const notYet = decide(input({ understanding: u({ intent: 'lead', status_check: 'signup' }) }))
    expect(notYet.reply).toMatch(/haven't finished signing up/)
    expect(notYet.contactUpdates).toEqual({})
  })

  it('treats an unknown category as Other', () => {
    const d = decide(ticketInput({ understanding: u({ intent: 'ticket', issue: { is_specific: true, category: 'Billing??' } }) }))
    expect(d.ticket).toMatchObject({ category: 'Other' })
  })
})

describe('opt-out, other and failures', () => {
  it('marks the contact not interested on opt-out', () => {
    const d = decide(input({
      conversation: { id: 10, mode: 'outbound', active_flow: null, clarify_asked: false },
      understanding: u({ intent: 'opt_out' }),
    }))
    expect(d.action).toBe('opt_out')
    expect(d.contactUpdates).toEqual({ status: 'not_interested' })
  })

  it('replies with the LLM text for off-topic messages and saves nothing', () => {
    const d = decide(input({ understanding: u({ intent: 'other', reply: 'I can help with programs or support.' }) }))
    expect(d).toMatchObject({ action: 'reply', reply: 'I can help with programs or support.', contactUpdates: {} })
  })

  it('falls back safely when the LLM fails and changes no data', () => {
    const d = decide(input({ understanding: null, llmFailure: 'rate_limited' }))
    expect(d.action).toBe('fallback')
    expect(d.lead).toBeUndefined()
    expect(d.ticket).toBeUndefined()
    expect(d.contactUpdates).toEqual({})
    expect(d.reply).toMatch(/few seconds/)
  })
})
