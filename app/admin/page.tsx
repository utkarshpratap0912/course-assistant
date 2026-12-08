'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'

interface Lead {
  id: number
  conversation_id: number
  full_name: string
  email: string
  phone: string
  program: string
  years_exp: number
  occupation: string
  career_goal: string | null
  status: string
  created_at: string
}

interface Ticket {
  id: number
  conversation_id: number
  summary: string
  details: string
  category: string
  status: string
  created_at: string
  updated_at: string
  contact_name: string
  contact_phone: string
  enrolled_program: string | null
  cohort: string | null
}

// From GET /api/nudge: where each past visitor is, and the nudge they would get.
interface Contact {
  id: number
  name: string
  phone: string
  interested_program: string | null
  stage: 'not_contacted' | 'awaiting_reply' | 'details_pending' | 'replied' | 'lead' | 'opted_out'
  stage_label: string
  missing: string
  can_nudge: boolean
  preview: string | null
  nudges_sent: number
  unanswered_nudge_id: number | null
}

const STAGE_TONE: Record<Contact['stage'], string> = {
  not_contacted: 'bg-gray-100 text-gray-600',
  awaiting_reply: 'bg-sky-100 text-sky-700',
  details_pending: 'bg-amber-100 text-amber-800',
  replied: 'bg-indigo-100 text-indigo-700',
  lead: 'bg-green-100 text-green-700',
  opted_out: 'bg-red-100 text-red-600',
}

type NudgeState = { ok: true; conversationId: number } | { ok: false; error: string } | 'sending'

type Tab = 'leads' | 'tickets' | 'nudge'

export default function AdminPage() {
  const [tab, setTab]           = useState<Tab>('leads')
  const [leads, setLeads]       = useState<Lead[]>([])
  const [tickets, setTickets]   = useState<Ticket[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [nudgeStatus, setNudgeStatus] = useState<Record<number, NudgeState>>({})
  const [loading, setLoading]   = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [lr, tr, cr] = await Promise.all([
        fetch('/api/leads').then((r) => r.json()),
        fetch('/api/tickets').then((r) => r.json()),
        fetch('/api/nudge').then((r) => r.json()),
      ])
      setLeads(lr.leads ?? [])
      setTickets(tr.tickets ?? [])
      setContacts(cr.contacts ?? [])
    } catch {
      // silent — data stays stale
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function handleNudge(contactId: number) {
    setNudgeStatus((prev) => ({ ...prev, [contactId]: 'sending' }))
    try {
      const res = await fetch('/api/nudge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_id: contactId }),
      })
      const data = await res.json()
      setNudgeStatus((prev) => ({
        ...prev,
        [contactId]: res.ok ? { ok: true, conversationId: data.conversation_id } : { ok: false, error: data.error ?? 'Error' },
      }))
      if (res.ok) load() // stages and nudge counts changed
    } catch {
      setNudgeStatus((prev) => ({ ...prev, [contactId]: { ok: false, error: 'Network error' } }))
    }
  }

  const statusBadge = (s: string) => {
    const map: Record<string, string> = {
      new: 'bg-blue-100 text-blue-700',
      contacted: 'bg-yellow-100 text-yellow-700',
      enrolled: 'bg-green-100 text-green-700',
      open: 'bg-orange-100 text-orange-700',
      in_progress: 'bg-yellow-100 text-yellow-700',
      resolved: 'bg-green-100 text-green-700',
      closed: 'bg-gray-100 text-gray-500',
    }
    return map[s] ?? 'bg-gray-100 text-gray-600'
  }

  const catBadge: Record<string, string> = {
    Login: 'bg-red-100 text-red-600',
    Access: 'bg-orange-100 text-orange-700',
    Payment: 'bg-purple-100 text-purple-600',
    Recording: 'bg-blue-100 text-blue-600',
    Enrollment: 'bg-emerald-100 text-emerald-700',
    Other: 'bg-gray-100 text-gray-600',
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-teal-600 text-white px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Airtribe Admin</h1>
          <p className="text-sm text-teal-100">Leads · Tickets · Nudges</p>
        </div>
        <Link href="/" className="text-sm bg-white text-teal-700 px-4 py-2 rounded-lg hover:bg-teal-50 font-medium">
          ← Chat
        </Link>
      </div>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-6 flex gap-6">
        {(['leads', 'tickets', 'nudge'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`py-3 text-sm font-medium border-b-2 transition-colors capitalize ${
              tab === t ? 'border-teal-600 text-teal-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t === 'nudge' ? 'Outbound Nudges' : t.charAt(0).toUpperCase() + t.slice(1)}
            {t === 'leads' && leads.length > 0 && (
              <span className="ml-1.5 bg-teal-100 text-teal-700 text-xs px-1.5 py-0.5 rounded-full">{leads.length}</span>
            )}
            {t === 'tickets' && tickets.length > 0 && (
              <span className="ml-1.5 bg-orange-100 text-orange-700 text-xs px-1.5 py-0.5 rounded-full">{tickets.length}</span>
            )}
          </button>
        ))}
        <button onClick={load} className="ml-auto text-xs text-gray-400 hover:text-gray-600 py-3">
          {loading ? 'Refreshing…' : '↺ Refresh'}
        </button>
      </div>

      <div className="p-6">
        {/* LEADS */}
        {tab === 'leads' && (
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">All Leads ({leads.length})</h2>
            {leads.length === 0 ? (
              <p className="text-gray-400 text-sm">No leads yet. Chat with the bot as a visitor interested in a program.</p>
            ) : (
              <div className="space-y-3">
                {leads.map((l) => (
                  <div key={l.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-semibold text-gray-900">{l.full_name}</p>
                        <p className="text-sm text-gray-500">{l.email} · {l.phone}</p>
                        <p className="text-sm text-teal-700 font-medium mt-1">{l.program}</p>
                        <p className="text-xs text-gray-500 mt-1">{l.occupation} · {l.years_exp} yr{l.years_exp !== 1 ? 's' : ''} exp</p>
                        {l.career_goal && <p className="text-xs text-gray-500 mt-0.5">Goal: {l.career_goal}</p>}
                      </div>
                      <div className="text-right">
                        <span className={`text-xs px-2 py-1 rounded-full ${statusBadge(l.status)}`}>{l.status}</span>
                        <p className="text-xs text-gray-400 mt-1">Lead #{l.id}</p>
                        <p className="text-xs text-gray-400">{new Date(l.created_at).toLocaleDateString()}</p>
                        <Link href={`/?c=${l.conversation_id}`} className="text-xs text-teal-600 hover:underline">Open chat →</Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TICKETS */}
        {tab === 'tickets' && (
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">All Tickets ({tickets.length})</h2>
            {tickets.length === 0 ? (
              <p className="text-gray-400 text-sm">No tickets yet. Chat with the bot as an enrolled learner with an issue.</p>
            ) : (
              <div className="space-y-3">
                {tickets.map((t) => (
                  <div key={t.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0 mr-4">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs px-2 py-0.5 rounded ${catBadge[t.category] ?? 'bg-gray-100 text-gray-600'}`}>
                            {t.category}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded ${statusBadge(t.status)}`}>{t.status}</span>
                        </div>
                        <p className="text-sm text-gray-800">{t.summary}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {t.contact_name} · {t.contact_phone}
                          {t.enrolled_program && ` · ${t.enrolled_program}, ${t.cohort}`}
                        </p>
                        <details className="mt-2">
                          <summary className="text-xs text-gray-500 cursor-pointer">Learner&apos;s messages</summary>
                          <p className="text-xs text-gray-600 whitespace-pre-wrap mt-1 bg-gray-50 p-2 rounded">{t.details}</p>
                        </details>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs text-gray-400">Ticket #{t.id}</p>
                        <p className="text-xs text-gray-400">{new Date(t.created_at).toLocaleDateString()}</p>
                        {t.updated_at !== t.created_at && (
                          <p className="text-xs text-gray-400">updated {new Date(t.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                        )}
                        <Link href={`/?c=${t.conversation_id}`} className="text-xs text-teal-600 hover:underline">Open chat →</Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* NUDGE */}
        {tab === 'nudge' && (
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-1">Send Outbound Nudges</h2>
            <p className="text-xs text-gray-500 mb-4">
              Pick a past visitor and send them a re-engagement message, then open the chat to reply as them. The
              message depends on where they are: someone who already said they&apos;re interested is asked only for the
              missing details. Leads, opted-out contacts and visitors with an unanswered nudge are blocked by the server.
            </p>
            {contacts.length === 0 ? (
              <p className="text-gray-400 text-sm">No visitors yet.</p>
            ) : (
              <div className="space-y-3">
                {contacts.map((c) => {
                  const s = nudgeStatus[c.id]
                  return (
                    <div key={c.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-gray-900">{c.name}</p>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${STAGE_TONE[c.stage]}`}>{c.stage_label}</span>
                          {c.nudges_sent > 0 && <span className="text-[11px] text-gray-400">{c.nudges_sent} nudge{c.nudges_sent === 1 ? '' : 's'} sent</span>}
                        </div>
                        <p className="text-sm text-gray-500">{c.phone}</p>
                        <p className="text-xs text-teal-600 mt-0.5">
                          {c.interested_program ? `Interested in: ${c.interested_program}` : 'No program picked yet'}
                          {c.stage !== 'lead' && c.missing && <span className="text-gray-500"> · missing: {c.missing}</span>}
                        </p>
                        {c.preview && !(s && s !== 'sending' && s.ok) && (
                          <p className="mt-2 text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded px-2 py-1.5">
                            <span className="text-gray-400">Will send: </span>{c.preview}
                          </p>
                        )}
                      </div>
                      <div className="text-right max-w-xs shrink-0">
                        {s && s !== 'sending' && s.ok ? (
                          <Link href={`/?c=${s.conversationId}`} className="text-sm text-green-700 hover:underline">
                            Sent. Open chat →
                          </Link>
                        ) : !c.can_nudge ? (
                          c.unanswered_nudge_id ? (
                            <Link href={`/?c=${c.unanswered_nudge_id}`} className="text-xs text-sky-700 hover:underline">
                              Waiting for reply. Open chat →
                            </Link>
                          ) : (
                            <span className="text-xs text-gray-400">{c.stage === 'opted_out' ? 'Cannot be nudged' : 'No nudge needed'}</span>
                          )
                        ) : (
                          <>
                            <button
                              onClick={() => handleNudge(c.id)}
                              disabled={s === 'sending'}
                              className="text-sm bg-teal-600 text-white px-4 py-1.5 rounded-lg hover:bg-teal-700 disabled:opacity-50"
                            >
                              {s === 'sending' ? 'Sending…' : 'Send Nudge'}
                            </button>
                            {s && s !== 'sending' && !s.ok && <p className="text-xs text-red-500 mt-1">{s.error}</p>}
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
