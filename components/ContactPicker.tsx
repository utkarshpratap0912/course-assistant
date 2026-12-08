'use client'

import { useEffect, useState } from 'react'
import type { Contact, Conversation } from '@/lib/ui-types'
import { chatTime, conversationLabel, type LabelKind } from '@/lib/conversation-label'

interface Props {
  selectedContactId?: number
  selectedConvId?: number
  refreshKey: number
  onSelectConversation: (contact: Contact, conv: Conversation) => void
  onNewChat: () => void
}

const KIND_DOT: Record<LabelKind, string> = {
  ticket: 'bg-orange-500',
  lead: 'bg-green-500',
  nudge: 'bg-purple-500',
  question: 'bg-cyan-500',
  chat: 'bg-gray-400',
  new: 'bg-gray-300',
}

const STATUS_TONE = {
  open: 'bg-orange-100 text-orange-700',
  done: 'bg-green-100 text-green-700',
  waiting: 'bg-gray-100 text-gray-500',
} as const

function badge(c: Contact): { label: string; className: string } {
  if (c.type === 'learner') return { label: 'Learner', className: 'bg-blue-100 text-blue-700' }
  if (c.status === 'converted') return { label: 'Lead', className: 'bg-green-100 text-green-700' }
  if (c.status === 'not_interested') return { label: 'Opted out', className: 'bg-red-100 text-red-600' }
  return { label: 'Visitor', className: 'bg-gray-100 text-gray-600' }
}

export default function ContactPicker({ selectedContactId, selectedConvId, refreshKey, onSelectConversation, onNewChat }: Props) {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [conversations, setConversations] = useState<Record<number, Conversation[]>>({})
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/contacts')
      .then((r) => r.json())
      .then((d) => setContacts(d.contacts ?? []))
      .catch(() => {})
  }, [refreshKey])

  // Keep the open contact expanded and its conversation list fresh.
  // (Adjusting state during render when the prop changes, per React's guidance.)
  const [prevSelected, setPrevSelected] = useState(selectedContactId)
  if (selectedContactId !== prevSelected) {
    setPrevSelected(selectedContactId)
    if (selectedContactId) setExpandedId(selectedContactId)
  }

  useEffect(() => {
    if (!expandedId) return
    const contactId = expandedId
    fetch(`/api/conversations?contact_id=${contactId}`)
      .then((r) => r.json())
      .then((d) => setConversations((prev) => ({ ...prev, [contactId]: d.conversations ?? [] })))
      .catch(() => setConversations((prev) => ({ ...prev, [contactId]: [] })))
  }, [expandedId, refreshKey])

  async function startConversation(c: Contact) {
    setError('')
    const res = await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact_id: c.id }),
    })
    const d = await res.json()
    if (!res.ok) {
      setError(d.error ?? 'Could not start a conversation')
      return
    }
    setExpandedId(c.id)
    setConversations((prev) => ({ ...prev, [c.id]: [d.conversation, ...(prev[c.id] ?? [])] }))
    onSelectConversation(c, d.conversation)
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-3 border-b border-gray-100">
        <button
          onClick={() => { setError(''); onNewChat() }}
          className="w-full py-2 px-4 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 transition-colors"
        >
          + New Chat
        </button>
      </div>

      {error && <p className="px-4 py-2 text-xs text-red-600 bg-red-50 border-b border-red-100">{error}</p>}

      {contacts.map((c) => {
        const b = badge(c)
        const program = c.enrolled_program ?? c.interested_program
        return (
          <div key={c.id}>
            <button
              onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}
              className={`w-full text-left px-4 py-3 border-b border-gray-100 hover:bg-gray-50 transition-colors ${
                selectedContactId === c.id ? 'bg-teal-50' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm text-gray-900 truncate">{c.name}</p>
                  <p className="text-xs text-gray-500 truncate">{c.phone}</p>
                  {program && (
                    <p className="text-xs text-teal-600 truncate">
                      {program}{c.cohort ? ` · ${c.cohort}` : ''}
                    </p>
                  )}
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full ml-2 shrink-0 ${b.className}`}>{b.label}</span>
              </div>
            </button>

            {expandedId === c.id && (
              <div className="bg-gray-50 border-b border-gray-200">
                <button
                  onClick={() => startConversation(c)}
                  className="w-full text-left px-6 py-2 text-xs text-teal-600 hover:bg-teal-50 font-medium"
                >
                  + New conversation
                </button>
                {(conversations[c.id] ?? []).map((conv) => {
                  const label = conversationLabel(conv)
                  return (
                    <button
                      key={conv.id}
                      onClick={() => onSelectConversation(c, conv)}
                      title={label.title}
                      className={`w-full text-left px-6 py-2 border-t border-gray-100 hover:bg-gray-100 ${
                        selectedConvId === conv.id ? 'bg-teal-100' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${KIND_DOT[label.kind]}`} />
                        <p className="flex-1 min-w-0 text-xs font-medium text-gray-800 truncate">{label.title}</p>
                        <span className="text-[10px] text-gray-400 shrink-0">{chatTime(conv.updated_at)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 pl-3">
                        <p className="flex-1 min-w-0 text-xs text-gray-500 truncate">{conv.last_message ?? 'No messages yet'}</p>
                        {label.status && (
                          <span className={`text-[10px] px-1.5 rounded-full shrink-0 ${STATUS_TONE[label.status.tone]}`}>
                            {label.status.text}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
                {conversations[c.id]?.length === 0 && (
                  <p className="px-6 py-2 text-xs text-gray-400">No conversations yet</p>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
