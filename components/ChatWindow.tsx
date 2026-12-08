'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import type { BotDecision, Contact, Conversation, Message } from '@/lib/ui-types'
import BotDecisionPanel from './BotDecisionPanel'
import { useSpeech } from '@/lib/use-speech'

interface Props {
  contact: Contact
  conversation: Conversation
  onBack: () => void
  onActivity: () => void
}

function TypingIndicator() {
  return (
    <div className="flex justify-start mb-1">
      <div className="flex items-end gap-2">
        {/* Avatar */}
        <div className="w-7 h-7 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
          A
        </div>
        <div className="bg-white border border-gray-100 shadow-sm px-4 py-3 rounded-2xl rounded-bl-sm">
          <div className="flex items-center gap-1">
            <span
              className="w-2 h-2 bg-gray-400 rounded-full inline-block animate-bounce"
              style={{ animationDelay: '0ms', animationDuration: '1s' }}
            />
            <span
              className="w-2 h-2 bg-gray-400 rounded-full inline-block animate-bounce"
              style={{ animationDelay: '200ms', animationDuration: '1s' }}
            />
            <span
              className="w-2 h-2 bg-gray-400 rounded-full inline-block animate-bounce"
              style={{ animationDelay: '400ms', animationDuration: '1s' }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ChatWindow({ contact, conversation, onBack, onActivity }: Props) {
  const [messages, setMessages]     = useState<Message[]>([])
  const [decisions, setDecisions]   = useState<BotDecision[]>([])
  const [input, setInput]           = useState('')
  const [sending, setSending]       = useState(false)
  const [showDebug, setShowDebug]   = useState(false)
  const [error, setError]           = useState('')
  const bottomRef                   = useRef<HTMLDivElement>(null)
  const inputRef                    = useRef<HTMLInputElement>(null)

  const [freshIds, setFreshIds]     = useState<Set<number>>(new Set())
  const seenIds                     = useRef<Set<number> | null>(null)

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetch(`/api/conversations/${conversation.id}/messages`)
      const data = await res.json()
      const next: Message[] = data.messages ?? []
      // Animate only bot messages that arrived since the last load (not the history on open).
      if (seenIds.current) {
        const seen = seenIds.current
        setFreshIds(new Set(next.filter((m) => m.role === 'bot' && !seen.has(m.id)).map((m) => m.id)))
      }
      seenIds.current = new Set(next.map((m) => m.id))
      setMessages(next)
      setDecisions(data.decisions ?? [])
    } catch {
      setError('Failed to load messages')
    }
  }, [conversation.id])

  useEffect(() => {
    loadMessages()
  }, [loadMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  // Voice typing: whatever was typed before pressing the mic stays, and the live
  // transcript is appended after it as the person speaks.
  const voiceBase = useRef('')
  const voiceOn = useRef(false)
  const speech = useSpeech((text) => {
    if (!voiceOn.current) return // ignore late words after the message was sent
    const base = voiceBase.current
    setInput(base && text ? `${base} ${text}` : base || text)
  })

  function toggleMic() {
    if (speech.listening) {
      speech.stop()
      setTimeout(() => inputRef.current?.focus(), 50)
      return
    }
    voiceBase.current = input.trim()
    voiceOn.current = true
    speech.start()
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault()
    const text = input.trim()
    if (!text || sending) return

    voiceOn.current = false
    if (speech.listening) speech.stop()
    setInput('')
    setSending(true)
    setError('')

    // Optimistically add user message
    const tempId = Date.now()
    const tempMsg: Message = {
      id: tempId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, tempMsg])
    const startedAt = Date.now()

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: conversation.id, content: text }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'Failed to send message')
        setMessages((prev) => prev.filter((m) => m.id !== tempId))
        return
      }

      // Keep the typing dots up for a moment even when the reply is fast, so it reads
      // like someone typing rather than text being pasted in.
      const MIN_TYPING_MS = 1100
      const wait = MIN_TYPING_MS - (Date.now() - startedAt)
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))

      await loadMessages()
      onActivity()
    } catch {
      setError('Network error. Please try again.')
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
    } finally {
      setSending(false)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  // Group messages so consecutive same-role messages don't repeat avatars
  const isLastInGroup = (i: number) =>
    i === messages.length - 1 || messages[i + 1]?.role !== messages[i].role

  const initials = contact.name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2)

  return (
    <div className="flex flex-col h-full bg-[#f0f2f5]">
      {/* Header */}
      <div className="flex items-center px-4 py-3 bg-teal-700 text-white shadow-md z-10">
        <button onClick={onBack} className="mr-3 hover:text-teal-200 text-xl leading-none">‹</button>

        {/* Contact avatar */}
        <div className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center text-white font-bold text-sm mr-3 shrink-0">
          {initials}
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm leading-tight">{contact.name}</p>
          <p className="text-xs text-teal-200 truncate">
            {contact.phone} ·{' '}
            {contact.type === 'learner'
              ? `${contact.enrolled_program} · ${contact.cohort}`
              : 'Visitor'}
            {conversation.mode === 'outbound' && ' · Outbound nudge'}
          </p>
        </div>

        <button
          onClick={() => setShowDebug(!showDebug)}
          className={`text-xs px-3 py-1 rounded-full border transition-colors ${
            showDebug
              ? 'bg-white text-teal-700 border-white'
              : 'border-teal-400 text-teal-100 hover:border-white hover:text-white'
          }`}
        >
          {showDebug ? '✕ Debug' : '🔍 Debug'}
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Chat area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-0.5">
            {messages.length === 0 && !sending && (
              <div className="flex justify-center mt-8">
                <span className="bg-white/60 text-gray-500 text-xs px-4 py-1.5 rounded-full shadow-sm">
                  Conversation started
                </span>
              </div>
            )}

            {messages.map((msg, i) => {
              const isUser = msg.role === 'user'
              const showAvatar = !isUser && isLastInGroup(i)

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'} ${
                    isLastInGroup(i) ? 'mb-2' : 'mb-0.5'
                  } ${freshIds.has(msg.id) ? 'msg-in' : ''}`}
                >
                  {/* Bot avatar — only on last in group */}
                  {!isUser && (
                    <div className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-white text-xs font-bold ${showAvatar ? 'bg-teal-500 visible' : 'invisible'}`}>
                      A
                    </div>
                  )}

                  <div className={`max-w-[85%] md:max-w-[70%] xl:max-w-[60%] ${isUser ? 'items-end' : 'items-start'} flex flex-col`}>
                    <div
                      className={`px-3 py-2 text-sm leading-relaxed shadow-sm ${
                        isUser
                          ? 'bg-teal-600 text-white rounded-2xl rounded-br-sm'
                          : 'bg-white text-gray-800 rounded-2xl rounded-bl-sm border border-gray-100'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                    {isLastInGroup(i) && (
                      <span className={`text-xs mt-0.5 px-1 ${isUser ? 'text-gray-400' : 'text-gray-400'}`}>
                        {formatTime(msg.created_at)}
                        {isUser && ' ✓✓'}
                      </span>
                    )}
                  </div>

                  {/* User avatar placeholder for spacing */}
                  {isUser && <div className="w-7 shrink-0" />}
                </div>
              )
            })}

            {/* Typing indicator */}
            {sending && <TypingIndicator />}

            <div ref={bottomRef} />
          </div>

          {(error || speech.error) && (
            <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-red-600 text-sm flex items-center gap-2">
              <span>⚠</span> {error || speech.error}
              <button onClick={() => { setError(''); speech.clearError() }} className="ml-auto text-red-400 hover:text-red-600">✕</button>
            </div>
          )}

          {/* Input bar */}
          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 px-3 py-2.5 bg-[#f0f2f5] border-t border-gray-200"
          >
            <div
              className={`flex-1 bg-white rounded-full pl-4 pr-1.5 py-1.5 flex items-center gap-2 shadow-sm border transition-colors ${
                speech.listening ? 'border-red-300 ring-2 ring-red-100' : 'border-gray-200'
              }`}
            >
              <input
                ref={inputRef}
                className="flex-1 text-sm text-gray-800 focus:outline-none bg-transparent placeholder-gray-400 py-0.5"
                placeholder={speech.listening ? 'Listening… speak now' : 'Type a message'}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                readOnly={speech.listening}
                disabled={sending}
                autoFocus
              />
              {speech.supported && (
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={sending}
                  aria-label={speech.listening ? 'Stop voice typing' : 'Start voice typing'}
                  title={speech.listening ? 'Stop voice typing' : 'Voice typing'}
                  className={`relative w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                    speech.listening ? 'bg-red-500 text-white' : 'text-gray-500 hover:text-teal-700 hover:bg-gray-100'
                  }`}
                >
                  {speech.listening && <span className="absolute inset-0 rounded-full bg-red-400 animate-ping opacity-60" />}
                  <svg className="relative w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path strokeLinecap="round" d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="w-10 h-10 bg-teal-600 text-white rounded-full flex items-center justify-center hover:bg-teal-700 disabled:opacity-40 transition-colors shadow-sm shrink-0"
            >
              <svg className="w-5 h-5 translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </form>
        </div>

        {/* Debug panel */}
        {showDebug && (
          <BotDecisionPanel decisions={decisions} />
        )}
      </div>
    </div>
  )
}
