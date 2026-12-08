import { askFor, firstName, type LeadField, type Program } from './bot/fields'

// Where a past visitor is, as seen from the Outbound Nudges view. The code decides who
// may be nudged and what the nudge says; the LLM is not involved.
export type NudgeStage =
  | 'not_contacted'     // never nudged
  | 'awaiting_reply'    // nudged, hasn't replied yet: blocked (the brief: "if they don't reply, nothing else happens")
  | 'details_pending'   // said they're interested but stopped before giving every detail
  | 'replied'           // replied to an earlier nudge, nothing in progress
  | 'lead'              // all details given: sales already has them
  | 'opted_out'         // asked not to be contacted: never nudged again

export interface NudgeContact {
  name: string
  status: 'active' | 'not_interested' | 'converted'
  interested_program: Program | null
  email: string | null
  years_exp: number | string | null
  occupation: string | null
  unanswered_nudge_id: number | null   // an outbound conversation with no reply yet
  signup_in_progress: boolean          // a conversation is mid sign-up (active_flow = 'lead')
  nudges_sent: number
}

export function missingDetails(c: Pick<NudgeContact, 'interested_program' | 'email' | 'years_exp' | 'occupation'>): LeadField[] {
  const missing: LeadField[] = []
  if (!c.interested_program) missing.push('program')
  if (!c.email) missing.push('email')
  if (c.years_exp === null || c.years_exp === undefined || c.years_exp === '') missing.push('years_exp')
  if (!c.occupation) missing.push('occupation')
  return missing
}

export function nudgeStage(c: NudgeContact): NudgeStage {
  if (c.status === 'not_interested') return 'opted_out'
  if (c.status === 'converted') return 'lead'
  if (c.unanswered_nudge_id) return 'awaiting_reply'
  if (c.signup_in_progress && c.interested_program && missingDetails(c).length > 0) return 'details_pending'
  if (c.nudges_sent > 0) return 'replied'
  return 'not_contacted'
}

export const canNudge = (stage: NudgeStage) => stage !== 'opted_out' && stage !== 'lead' && stage !== 'awaiting_reply'

// The nudge text follows the stage: someone who already said yes is not asked whether
// they're still interested, just for the details still missing.
export function nudgeMessage(c: NudgeContact, stage: NudgeStage = nudgeStage(c)): string {
  const first = firstName(c.name)
  const program = c.interested_program
  if (stage === 'details_pending' && program) {
    const missing = missingDetails(c).filter((f) => f !== 'program')
    const need = missing.length === 1 ? 'one more detail' : 'a few more details'
    return `Hey ${first}, you mentioned you're interested in our ${program} program. To pass your details to our admissions team, I just need ${need}. ${askFor(missing, c.years_exp)}`
  }
  return program
    ? `Hey ${first}, you were checking out our ${program} program. Do you have any questions about it I can help with? Or, if you're ready, I can help you get started.`
    : `Hey ${first}, you visited Airtribe a while back. Do you have any questions about our programs I can help with? Or, if you're ready, I can help you find the right one and get started.`
}

export const STAGE_LABEL: Record<NudgeStage, string> = {
  not_contacted: 'Not contacted yet',
  awaiting_reply: 'Nudged, no reply yet',
  details_pending: 'Interested, details pending',
  replied: 'Replied to an earlier nudge',
  lead: 'Already a lead',
  opted_out: 'Opted out',
}

const FIELD_LABEL: Record<LeadField, string> = {
  program: 'program', email: 'email', years_exp: 'experience', occupation: 'role', phone: 'phone',
}
export const missingLabel = (c: Parameters<typeof missingDetails>[0]) => missingDetails(c).map((f) => FIELD_LABEL[f]).join(', ')
