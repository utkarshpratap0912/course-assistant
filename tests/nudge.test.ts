import { describe, expect, it } from 'vitest'
import { canNudge, missingLabel, nudgeMessage, nudgeStage, type NudgeContact } from '@/lib/nudge'

const riya: NudgeContact = {
  name: 'Riya Patel', status: 'active', interested_program: 'Data Analytics', email: null, years_exp: null, occupation: null,
  unanswered_nudge_id: null, signup_in_progress: false, nudges_sent: 0,
}

describe('nudge stage', () => {
  it('follows where the visitor is', () => {
    expect(nudgeStage(riya)).toBe('not_contacted')
    expect(nudgeStage({ ...riya, nudges_sent: 1, unanswered_nudge_id: 42 })).toBe('awaiting_reply')
    expect(nudgeStage({ ...riya, nudges_sent: 1, signup_in_progress: true })).toBe('details_pending')
    expect(nudgeStage({ ...riya, nudges_sent: 1 })).toBe('replied')
    expect(nudgeStage({ ...riya, status: 'converted' })).toBe('lead')
    expect(nudgeStage({ ...riya, status: 'not_interested', signup_in_progress: true })).toBe('opted_out')
  })

  it('blocks leads, opted-out contacts and unanswered nudges', () => {
    expect(canNudge('awaiting_reply')).toBe(false)
    expect(canNudge('lead')).toBe(false)
    expect(canNudge('opted_out')).toBe(false)
    expect(canNudge('details_pending')).toBe(true)
  })
})

describe('nudge message', () => {
  it('first nudge asks whether they have questions or want to start', () => {
    expect(nudgeMessage(riya)).toMatch(/^Hey Riya, you were checking out our Data Analytics program\. Do you have any questions/)
  })

  it('after they said yes, asks only for the missing details instead of "still interested?"', () => {
    const pending = { ...riya, nudges_sent: 1, signup_in_progress: true }
    expect(nudgeMessage(pending)).toBe(
      "Hey Riya, you mentioned you're interested in our Data Analytics program. To pass your details to our admissions team, " +
      'I just need a few more details. Could you share your email address, and how many years of work experience you have?',
    )
    expect(missingLabel(pending)).toBe('email, experience, role')
  })

  it('asks for the one detail left, with role examples that fit their experience', () => {
    const almost = { ...riya, email: 'riya@gmail.com', years_exp: 3, nudges_sent: 1, signup_in_progress: true }
    expect(nudgeMessage(almost)).toMatch(/I just need one more detail\. Could you share your current role \(for example "Software Engineer at Acme"\)\?$/)
  })
})
