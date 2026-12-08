import { describe, expect, it } from 'vitest'
import { greeting, type GreetingInput } from '@/lib/bot/greeting'

const visitor: GreetingInput = {
  name: 'Utkarsh Singh',
  type: 'visitor',
  enrolledProgram: null,
  cohort: null,
  interestedProgram: null,
  leadPrograms: [],
  previous: null,
  openTickets: [],
}

describe('greeting', () => {
  it('welcomes a brand-new visitor', () => {
    const g = greeting(visitor)
    expect(g.kind).toBe('new')
    expect(g.text).toMatch(/^Hi Utkarsh, welcome to Airtribe!/)
    expect(g.text).toMatch(/How can I help you today\?$/)
  })

  it('mentions the cohort for a first-time learner', () => {
    const g = greeting({ ...visitor, type: 'learner', enrolledProgram: 'Product Management', cohort: 'PM Cohort 12' })
    expect(g.kind).toBe('new')
    expect(g.text).toContain('PM Cohort 12')
  })

  it('offers to resume an unfinished sign-up', () => {
    const g = greeting({ ...visitor, interestedProgram: 'Data Analytics', previous: { activeFlow: 'lead', clarifyAsked: false } })
    expect(g.kind).toBe('resume_lead')
    expect(g.text).toContain('for the Data Analytics program')
    expect(g.text).toContain('pick up where we left off')
  })

  it('does not resume a sign-up that already became a lead', () => {
    const g = greeting({
      ...visitor,
      interestedProgram: 'Data Analytics',
      leadPrograms: ['Data Analytics'],
      previous: { activeFlow: 'lead', clarifyAsked: false },
    })
    expect(g.kind).toBe('returning')
    expect(g.text).toContain('admissions team has your details for Data Analytics')
  })

  it('offers to resume an issue left at the clarifying question', () => {
    const g = greeting({ ...visitor, type: 'learner', previous: { activeFlow: 'ticket', clarifyAsked: true } })
    expect(g.kind).toBe('resume_issue')
    expect(g.text).toContain('Do you still need help with that')
  })

  it('mentions the latest open ticket', () => {
    const g = greeting({
      ...visitor,
      type: 'learner',
      previous: { activeFlow: 'ticket', clarifyAsked: false },
      openTickets: [{ id: 7, category: 'Payment' }, { id: 3, category: 'Login' }],
    })
    expect(g.kind).toBe('open_ticket')
    expect(g.text).toContain('#7 about your payment issue (and 1 more)')
  })

  it('title-cases a name typed in capitals', () => {
    expect(greeting({ ...visitor, name: 'UTKARSH Pratap Singh' }).text).toMatch(/^Hi Utkarsh,/)
  })

  it('welcomes back a returning contact with nothing pending', () => {
    const g = greeting({ ...visitor, previous: { activeFlow: null, clarifyAsked: false } })
    expect(g.kind).toBe('returning')
    expect(g.text).toBe('Welcome back, Utkarsh! How can I help you today?')
  })
})
