export interface Contact {
  id: number
  name: string
  phone: string
  type: 'visitor' | 'learner'
  status: 'active' | 'not_interested' | 'converted'
  enrolled_program: string | null
  cohort: string | null
  interested_program: string | null
  email: string | null
  years_exp: number | null
  occupation: string | null
}

export interface Conversation {
  id: number
  contact_id: number
  mode: 'inbound' | 'outbound'
  active_flow: 'lead' | 'ticket' | null
  updated_at: string
  last_message: string | null
  message_count: number
  // What happened in it, for the conversation label (lib/conversation-label.ts).
  first_user_message?: string | null
  tickets?: { id: number; category: string; status: string }[] | null
  lead_programs?: string[] | null
  asked_programs?: string[] | null
  asked_any?: boolean | null
  nudge_program?: string | null
}

export interface Message {
  id: number
  role: 'user' | 'bot'
  content: string
  created_at: string
}

export interface BotDecision {
  id: number
  request_id: string | null
  user_message_id: number | null
  bot_message_id: number | null
  intent: string | null
  extracted: Record<string, unknown> | null
  state_before: Record<string, unknown> | null
  action: string
  action_reason: string | null
  reply_source: string | null
  missing_fields: string[] | null
  invalid_fields: string[] | null
  lead_id: number | null
  ticket_id: number | null
  model: string | null
  llm_raw_response: string | null
  llm_latency_ms: number | null
  llm_attempts: number | null
  prompt_tokens: number | null
  output_tokens: number | null
  total_latency_ms: number | null
  error: string | null
  retrieval: Retrieval | null
  // Whole-turn LLM usage and its cost when it ran (null cost = model price unknown).
  llm_calls: number | null
  total_prompt_tokens: number | null
  total_output_tokens: number | null
  cost_usd: number | null
  user_message: string | null
  created_at: string
}

// How a program question was answered (lib/bot/answer.ts RetrievalTrace).
export interface Retrieval {
  question: string
  person?: string
  programs: string[]
  final_tier: 'summary' | 'details' | 'fallback'
  verified: boolean
  unanswered: string[]
  total_ms: number
  steps: {
    step: 'answer' | 'check'
    tier: 'summary' | 'details'
    ok: boolean
    model?: string
    prompt?: string
    raw?: string
    latency_ms: number
    attempts: number
    prompt_tokens: number | null
    output_tokens: number | null
    result: Record<string, unknown> | null
    error: string | null
  }[]
}
