'use client'

import { useState } from 'react'
import type { BotDecision, Retrieval } from '@/lib/ui-types'

const actionColor: Record<string, string> = {
  create_lead: 'bg-green-100 text-green-700',
  duplicate_lead: 'bg-amber-100 text-amber-700',
  collect_lead: 'bg-blue-100 text-blue-700',
  create_ticket: 'bg-orange-100 text-orange-700',
  update_ticket: 'bg-yellow-100 text-yellow-700',
  status_update: 'bg-yellow-50 text-yellow-700',
  clarify_issue: 'bg-sky-100 text-sky-700',
  opt_out: 'bg-red-100 text-red-600',
  nudge_sent: 'bg-purple-100 text-purple-700',
  greeting: 'bg-teal-100 text-teal-700',
  ask_goal: 'bg-amber-100 text-amber-700',
  recommend_program: 'bg-emerald-100 text-emerald-700',
  answer_question: 'bg-cyan-100 text-cyan-700',
  fallback: 'bg-red-100 text-red-700',
  reply: 'bg-gray-100 text-gray-600',
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div>
      <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">{label}</p>
      <div className="text-xs text-gray-700 break-words">{value}</div>
    </div>
  )
}

function Json({ value }: { value: unknown }) {
  return (
    <pre className="text-[11px] text-gray-600 whitespace-pre-wrap break-all bg-gray-50 p-2 rounded mt-0.5 max-h-48 overflow-auto">
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}

export default function BotDecisionPanel({ decisions }: { decisions: BotDecision[] }) {
  const [expanded, setExpanded] = useState<number | null>(null)
  const total = conversationUsage(decisions)

  return (
    <div className="w-80 border-l border-gray-200 bg-gray-50 overflow-y-auto flex flex-col">
      <div className="p-3 border-b border-gray-200 bg-white">
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Bot decisions</p>
        <p className="text-xs text-gray-500 mt-0.5">What the LLM understood vs what the code decided</p>
        <div className="mt-2 rounded border border-emerald-100 bg-emerald-50/60 px-2.5 py-2">
          <div className="flex items-baseline justify-between">
            <p className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide">LLM cost of this conversation</p>
            <p className="text-sm font-bold text-emerald-800">{usd(total.cost)}</p>
          </div>
          <p className="text-[11px] text-emerald-700 mt-0.5">
            {total.calls} LLM call{total.calls === 1 ? '' : 's'} · {tokens(total.input)} in / {tokens(total.output)} out tokens
            {total.unknown ? ' · some model prices unknown' : ''}
          </p>
        </div>
      </div>

      {decisions.length === 0 && <p className="text-xs text-gray-400 p-4 text-center">No decisions yet</p>}

      <div className="space-y-1.5 p-2">
        {decisions.map((d) => (
          <div key={d.id} className="bg-white rounded border border-gray-200 overflow-hidden">
            <button onClick={() => setExpanded(expanded === d.id ? null : d.id)} className="w-full text-left p-3">
              <p className="text-xs text-gray-500 truncate mb-1.5">
                {d.user_message ? `"${d.user_message}"` : d.action === 'greeting' ? 'Greeting' : 'Outbound nudge'}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                {d.intent && <span className="text-[11px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">intent: {d.intent}</span>}
                <span className={`text-[11px] px-1.5 py-0.5 rounded ${actionColor[d.action] ?? 'bg-gray-100 text-gray-600'}`}>
                  {d.action}
                </span>
                {d.lead_id && <span className="text-[11px] text-green-700">lead #{d.lead_id}</span>}
                {d.ticket_id && <span className="text-[11px] text-orange-700">ticket #{d.ticket_id}</span>}
                {d.retrieval && (
                  <span className={`text-[11px] px-1.5 py-0.5 rounded ${d.retrieval.verified ? 'bg-cyan-50 text-cyan-700' : 'bg-amber-50 text-amber-700'}`}>
                    answered from {d.retrieval.final_tier}{d.retrieval.verified ? ' ✓' : ''}
                  </span>
                )}
                {(d.llm_attempts ?? 0) > 1 && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700" title={d.model ? `Answered by ${d.model}` : undefined}>
                    retried ×{(d.llm_attempts ?? 1) - 1}
                  </span>
                )}
                <span
                  className="ml-auto text-[11px] text-gray-400"
                  title={timingTitle(d)}
                >
                  {seconds(d.total_latency_ms)}
                </span>
              </div>
              {d.llm_calls ? (
                <p className="text-[11px] text-gray-400 mt-1 text-right">
                  {tokens((d.total_prompt_tokens ?? 0) + (d.total_output_tokens ?? 0))} tokens · {usd(d.cost_usd)}
                </p>
              ) : null}
              {d.error && <p className="text-[11px] text-red-500 mt-1">LLM failed, safe fallback used</p>}
            </button>

            {expanded === d.id && (
              <div className="border-t border-gray-100 p-3 space-y-2">
                <Row label="Why" value={d.action_reason} />
                <Row label="Reply source" value={d.reply_source} />
                <Row label="Missing fields" value={d.missing_fields?.length ? d.missing_fields.join(', ') : null} />
                <Row label="Invalid fields" value={d.invalid_fields?.length ? d.invalid_fields.join(', ') : null} />
                {d.retrieval && <RetrievalTrace r={d.retrieval} />}
                <Row label="Extracted by LLM" value={d.extracted ? <Json value={d.extracted} /> : null} />
                <Row label="State before" value={d.state_before ? <Json value={d.state_before} /> : null} />
                <Row label="Time taken (server)" value={d.total_latency_ms !== null ? timingTitle(d) : null} />
                <Row label="Tokens & cost (this message)" value={d.llm_calls ? <UsageBreakdown d={d} /> : null} />
                <Row
                  label="LLM call"
                  value={d.model ? `${d.model} · ${seconds(d.llm_latency_ms)} · ${d.llm_attempts} attempt(s) · ${d.prompt_tokens ?? '?'} in / ${d.output_tokens ?? '?'} out tokens` : null}
                />
                <Row label="Error" value={d.error ? <span className="text-red-600">{d.error}</span> : null} />
                <Row label="Raw LLM output" value={d.llm_raw_response ? <Json value={safeParse(d.llm_raw_response)} /> : null} />
                <Row label="Request id" value={d.request_id ? <code className="text-[11px]">{d.request_id}</code> : null} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// "$0.00", "$0.0042"; null = a model's price is not in lib/bot/pricing.ts.
function usd(v: number | null | undefined): string {
  if (v === null || v === undefined) return 'price unknown'
  if (v === 0) return '$0.00'
  return v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(2)}`
}

// 2310 -> "2.3k"
function tokens(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

function conversationUsage(ds: BotDecision[]) {
  let cost: number | null = 0
  let unknown = false
  let calls = 0, input = 0, output = 0
  for (const d of ds) {
    if (!d.llm_calls) continue // greetings and nudges don't call the LLM
    calls += d.llm_calls
    input += d.total_prompt_tokens ?? 0
    output += d.total_output_tokens ?? 0
    if (d.cost_usd === null) unknown = true
    else if (cost !== null) cost += d.cost_usd
  }
  return { calls, input, output, cost: unknown ? null : cost, unknown }
}

// Each LLM call of one message: understanding, then any program-answer and check calls.
function UsageBreakdown({ d }: { d: BotDecision }) {
  const rows = [
    { name: 'Understand message', model: d.model, input: d.prompt_tokens, output: d.output_tokens },
    ...(d.retrieval?.steps ?? []).map((s) => ({
      name: `${s.step === 'answer' ? 'Answer' : 'Check'} from ${s.tier}`,
      model: s.model ?? null,
      input: s.prompt_tokens,
      output: s.output_tokens,
    })),
  ]
  return (
    <div className="space-y-0.5">
      {rows.map((r, i) => (
        <p key={i} className="text-[11px] text-gray-600">
          {r.name}: {r.input ?? 0} in / {r.output ?? 0} out{r.model ? <span className="text-gray-400"> · {r.model}</span> : null}
        </p>
      ))}
      <p className="text-[11px] font-medium text-gray-700">
        Total: {d.llm_calls} call{d.llm_calls === 1 ? '' : 's'} · {d.total_prompt_tokens ?? 0} in / {d.total_output_tokens ?? 0} out · {usd(d.cost_usd)}
      </p>
    </div>
  )
}

// 1880 -> "1.9s", 18 -> "18ms"
function seconds(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '–'
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
}

// Where a turn's time went: server-side, from receiving the message to the reply being ready.
function timingTitle(d: BotDecision): string {
  const total = d.total_latency_ms ?? 0
  const llm = d.llm_latency_ms ?? 0
  const qa = d.retrieval?.total_ms ?? 0
  const parts = [
    llm ? `understanding (LLM) ${seconds(llm)}` : null,
    qa ? `program answer ${seconds(qa)}` : null,
    `database + rules ${seconds(Math.max(0, total - llm - qa))}`,
  ].filter(Boolean)
  return `${seconds(total)} total: ${parts.join(' + ')}`
}

// Program Q&A: which tier answered, and what the check step said before replying.
function RetrievalTrace({ r }: { r: Retrieval }) {
  return (
    <div className="rounded border border-cyan-100 bg-cyan-50/40 p-2 space-y-1.5">
      <p className="text-[11px] font-semibold text-cyan-800 uppercase tracking-wide">Program question</p>
      <p className="text-xs text-gray-700">{r.question}</p>
      {r.person && <p className="text-[11px] text-gray-500">Asked by: {r.person}</p>}
      <p className="text-[11px] text-gray-500">
        Programs: {r.programs.length ? r.programs.join(', ') : 'all'} · answered from <b>{r.final_tier}</b> ·{' '}
        {r.verified ? 'check passed' : 'not fully verified'} · {r.total_ms}ms
      </p>
      <ol className="space-y-1">
        {r.steps.map((s, i) => (
          <li key={i} className="text-[11px] text-gray-600">
            <span className={s.ok ? 'text-gray-700' : 'text-red-600'}>
              {i + 1}. {s.step === 'answer' ? 'Answer' : 'Check'} from {s.tier}
            </span>{' '}
            · {s.latency_ms}ms · {s.prompt_tokens ?? '?'}/{s.output_tokens ?? '?'} tok
            {s.step === 'answer' && s.result && <> · {s.result.sufficient ? 'enough' : 'not enough'}</>}
            {s.step === 'check' && s.result && (
              <> · {s.result.complete ? 'complete' : 'incomplete'}, {s.result.grounded ? 'grounded' : 'NOT grounded'}</>
            )}
            {s.step === 'check' && typeof s.result?.note === 'string' && <p className="text-gray-500 italic">{s.result.note}</p>}
            {s.error && <p className="text-red-500">{s.error}</p>}
            {s.prompt && (
              <details>
                <summary className="cursor-pointer text-gray-500">Prompt &amp; raw output</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px] text-gray-700">{s.prompt}</pre>
                {s.raw && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-white p-1.5 text-[10px] text-gray-700">{s.raw}</pre>}
              </details>
            )}
          </li>
        ))}
      </ol>
      {r.unanswered.length > 0 && <p className="text-[11px] text-amber-700">Not in our data: {r.unanswered.join(', ')}</p>}
    </div>
  )
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return s
  }
}
