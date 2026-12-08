import { query } from '@/lib/db'
import type { Program } from './fields'

export interface ProgramSummary {
  name: Program
  title: string
  summary: string
}

export interface ProgramDetails extends ProgramSummary {
  details: string
  url: string | null
  as_of: string
}

// Tier 1: short summaries of every active program (small enough to go in every prompt).
export async function loadSummaries(): Promise<ProgramSummary[]> {
  const { rows } = await query<ProgramSummary>(
    'SELECT name, title, summary FROM programs WHERE is_active ORDER BY name',
  )
  return rows
}

// Tier 2: full details, only for the programs a question is about (all when none named).
export async function loadDetails(names: Program[]): Promise<ProgramDetails[]> {
  const { rows } = await query<ProgramDetails>(
    `SELECT name, title, summary, details, url, to_char(as_of, 'YYYY-MM-DD') AS as_of
       FROM programs
      WHERE is_active AND (cardinality($1::text[]) = 0 OR name = ANY($1::text[]))
      ORDER BY name`,
    [names],
  )
  return rows
}
