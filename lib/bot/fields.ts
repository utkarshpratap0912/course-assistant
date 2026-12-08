// Keys of the programs table (scripts/programs.sql), which the database enforces with
// foreign keys. Content (titles, summaries, details) lives in the table, not here.
export const PROGRAMS = ['Product Management', 'Backend Engineering', 'Generative AI', 'Data Analytics'] as const
export type Program = (typeof PROGRAMS)[number]

// The brief lists Login, Payment, Recording, Other "for example". Access and Enrollment
// were added because real messages kept being forced into Login or Payment.
export const TICKET_CATEGORIES = ['Login', 'Access', 'Payment', 'Recording', 'Enrollment', 'Other'] as const
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]

export type LeadField = 'program' | 'email' | 'years_exp' | 'occupation' | 'phone'

// Order the bot asks in: program first, because it decides the duplicate check.
export const LEAD_FIELD_ORDER: LeadField[] = ['program', 'email', 'years_exp', 'occupation']

type Result<T> = { ok: true; value: T } | { ok: false }
const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const bad = { ok: false } as const

export function normalizeProgram(input: string | null | undefined): Result<Program> {
  if (!input) return bad
  const s = input.toLowerCase()
  if (/product|\bpm\b/.test(s)) return ok('Product Management')
  if (/back[\s-]?end|software eng|\bsde\b|\bswe\b/.test(s)) return ok('Backend Engineering')
  if (/gen[\s-]?ai|generative/.test(s)) return ok('Generative AI')
  if (/analytic|\bdata\b|\bda\b/.test(s)) return ok('Data Analytics')
  return bad
}

export function normalizeCategory(input: string | null | undefined): TicketCategory {
  const match = TICKET_CATEGORIES.find((c) => c.toLowerCase() === input?.trim().toLowerCase())
  return match ?? 'Other'
}

// Phone is the contact's identity, so every format of the same number must map to one value.
// Numbers without a country code are assumed to be Indian (+91).
export function normalizePhone(input: string | null | undefined): Result<string> {
  if (!input) return bad
  const raw = input.trim()
  if (/[a-z]/i.test(raw)) return bad
  const digits = raw.replace(/\D/g, '')
  if (raw.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? ok(`+${digits}`) : bad
  if (digits.length === 10 && /^[6-9]/.test(digits)) return ok(`+91${digits}`)
  if (digits.length === 11 && digits.startsWith('0')) return normalizePhone(digits.slice(1))
  if (digits.length === 12 && digits.startsWith('91')) return ok(`+${digits}`)
  return bad
}

export const isValidPhone = (phone: string) => /^\+\d{8,15}$/.test(phone)

export function normalizeEmail(input: string | null | undefined): Result<string> {
  if (!input) return bad
  const email = input.trim().toLowerCase()
  const valid = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email) && !email.includes('..')
  return valid ? ok(email) : bad
}

export function parseYears(input: number | string | null | undefined): Result<number> {
  if (input === null || input === undefined || input === '') return bad
  let n: number
  if (typeof input === 'number') {
    n = input
  } else {
    const s = input.toLowerCase()
    if (/fresher|no experience|zero|none|student/.test(s)) return ok(0)
    const m = s.match(/\d+(\.\d+)?/)
    if (!m) return bad
    n = parseFloat(m[0])
  }
  if (!Number.isFinite(n) || n < 0 || n > 60) return bad
  return ok(Math.round(n * 10) / 10)
}

export function normalizeOccupation(input: string | null | undefined): Result<string> {
  if (!input) return bad
  const s = input.trim().replace(/\s+/g, ' ')
  return s.length >= 2 && s.length <= 120 && /[a-z]/i.test(s) ? ok(s) : bad
}

export function normalizeGoal(input: string | null | undefined): Result<string> {
  if (!input) return bad
  const s = input.trim().replace(/\s+/g, ' ')
  return s.length >= 3 && s.length <= 200 && /[a-z]/i.test(s) ? ok(s) : bad
}

export const GOAL_QUESTION =
  'What are you hoping to do next in your career: go deeper in your current field, or move towards something like product management, AI, data analytics or backend engineering?'

// The role examples match what we already know: someone with 4 years of experience
// isn't offered "Final-year student", and a fresher isn't offered a job title.
export function roleExamples(yearsExp?: number | string | null): string {
  const years = yearsExp === null || yearsExp === undefined || yearsExp === '' ? null : Number(yearsExp)
  if (years !== null && !Number.isNaN(years)) {
    return years >= 1 ? '"Software Engineer at Acme"' : '"Final-year student" or "Intern at Acme"'
  }
  return '"Software Engineer at Acme" or "Final-year student"'
}

const questions = (yearsExp?: number | string | null): Record<LeadField, string> => ({
  program: 'which program you are interested in (Product Management, Backend Engineering, Generative AI or Data Analytics)',
  email: 'your email address',
  years_exp: 'how many years of work experience you have',
  occupation: `your current role (for example ${roleExamples(yearsExp)})`,
  phone: 'a phone number we can reach you on',
})

const reAsks = (yearsExp?: number | string | null): Record<LeadField, string> => ({
  program: 'We currently offer Product Management, Backend Engineering, Generative AI and Data Analytics. Which of these are you interested in?',
  email: "That email address doesn't look quite right. Could you double-check it?",
  years_exp: "Sorry, I didn't catch your years of experience. Roughly how many years have you worked? (0 is fine if you're just starting out.)",
  occupation: `Could you tell me your current role? For example ${roleExamples(yearsExp)}.`,
  phone: "That phone number doesn't look right. Could you share it with the country code?",
})

// Order to ask in. Without a program we ask about their background first, so we can
// recommend one instead of making them pick from a list.
export function askOrder(missing: LeadField[]): LeadField[] {
  if (!missing.includes('program')) return missing
  const background: LeadField[] = ['occupation', 'years_exp']
  return [...background.filter((f) => missing.includes(f)), ...missing.filter((f) => !background.includes(f))]
}

// Ask for at most two details per message, so the visitor is never handed a form.
// Background questions are never mixed with the program question: we recommend instead.
export function askFor(fields: LeadField[], yearsExp?: number | string | null): string {
  const p = fields.indexOf('program')
  const beforeProgram = p > 0
  const QUESTIONS = questions(yearsExp)
  const qs = (beforeProgram ? fields.slice(0, p) : fields).slice(0, 2).map((f) => QUESTIONS[f])
  const lead = beforeProgram ? 'To suggest the program that fits you best, could you tell me' : 'Could you share'
  return qs.length === 2 ? `${lead} ${qs[0]}, and ${qs[1]}?` : `${lead} ${qs[0]}?`
}

// "UTKARSH pratap" -> "Utkarsh". Names typed all in one case are title-cased; mixed case is kept.
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? ''
  const oneCase = first === first.toUpperCase() || first === first.toLowerCase()
  return oneCase ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : first
}

export function reAsk(fields: LeadField[], yearsExp?: number | string | null): string {
  const RE_ASK = reAsks(yearsExp)
  return fields.slice(0, 2).map((f) => RE_ASK[f]).join(' ')
}
