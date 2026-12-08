import { z } from 'zod'
import type { LeadField, Program, TicketCategory } from './fields'

// What the LLM must return. It only *understands* the message; it never decides what to save.
export const UnderstandingSchema = z.object({
  intent: z.enum(['lead', 'ticket', 'opt_out', 'other']),
  // A question about our programs, answered by the retrieval step from the database.
  question: z
    .object({ asked: z.string().nullish(), programs: z.array(z.string()).nullish() })
    .nullish()
    .transform((v) => ({ asked: v?.asked?.trim() || null, programs: v?.programs ?? [] })),
  lead_fields: z
    .object({
      program: z.string().nullish(),
      email: z.string().nullish(),
      years_exp: z.union([z.number(), z.string()]).nullish(),
      occupation: z.string().nullish(),
      career_goal: z.string().nullish(),
    })
    .nullish()
    .transform((v) => v ?? {}),
  issue: z
    .object({
      summary: z.string().nullish(),
      category: z.string().nullish(),
      is_specific: z.boolean().nullish(),
      is_new_issue: z.boolean().nullish(),
    })
    .nullish()
    .transform((v) => v ?? {}),
  // The LLM's suggested program when the person hasn't picked one. Never saved as their
  // choice: the code shows it with the reason and asks them to confirm.
  recommendation: z
    .object({ program: z.string().nullish(), reason: z.string().nullish() })
    .nullish()
    .transform((v) => v ?? {}),
  // A follow-up about their career goal, tailored to their background. The code decides
  // whether to ask it; this is only the wording.
  goal_question: z.string().nullish(),
  // They asked to talk to a person / get a call from the team. That's a sales lead.
  wants_call: z.boolean().nullish(),
  // "Any update?": what they're asking the status of. The code answers from the database.
  status_check: z.string().nullish().transform((v) => (v === 'ticket' || v === 'signup' ? v : null)),
  reply: z.string().trim().min(1).max(1200),
})
export type Understanding = z.infer<typeof UnderstandingSchema>

export type LlmFailure = 'rate_limited' | 'timeout' | 'invalid_output' | 'error'

export interface ContactState {
  id: number
  name: string
  phone: string
  type: 'visitor' | 'learner'
  status: 'active' | 'not_interested' | 'converted'
  enrolled_program: Program | null
  cohort: string | null
  interested_program: Program | null
  email: string | null
  years_exp: number | null
  occupation: string | null
  career_goal: string | null
}

export interface ConversationState {
  id: number
  mode: 'inbound' | 'outbound'
  active_flow: 'lead' | 'ticket' | null
  clarify_asked: boolean
}

export interface OpenTicket {
  id: number
  category: TicketCategory
  summary: string
  status?: 'open' | 'in_progress'
}

export type Action =
  | 'collect_lead'
  | 'ask_goal'
  | 'recommend_program'
  | 'answer_question'
  | 'create_lead'
  | 'duplicate_lead'
  | 'clarify_issue'
  | 'create_ticket'
  | 'update_ticket'
  | 'status_update'
  | 'opt_out'
  | 'reply'
  | 'fallback'

export type ReplySource = 'llm' | 'template' | 'llm+template' | 'retrieval' | 'retrieval+template' | 'fallback'

export interface ContactUpdates {
  interested_program?: Program
  email?: string
  years_exp?: number
  occupation?: string
  career_goal?: string
  status?: ContactState['status']
}

export interface Decision {
  action: Action
  reason: string
  reply: string
  replySource: ReplySource
  contactUpdates: ContactUpdates
  conversationUpdates: Partial<Pick<ConversationState, 'active_flow' | 'clarify_asked'>>
  missingFields: LeadField[]
  invalidFields: LeadField[]
  lead?: { full_name: string; phone: string; email: string; program: Program; years_exp: number; occupation: string; career_goal: string | null }
  ticket?:
    | { kind: 'create'; category: TicketCategory; summary: string; details: string }
    | { kind: 'update'; ticketId: number; summary: string; details: string }
}
