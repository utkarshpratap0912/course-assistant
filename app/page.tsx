'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import ContactPicker from '@/components/ContactPicker'
import ChatWindow from '@/components/ChatWindow'
import NewChatModal from '@/components/NewChatModal'
import type { Contact, Conversation } from '@/lib/ui-types'

export default function Home() {
  const [contact, setContact] = useState<Contact | null>(null)
  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [showNewChat, setShowNewChat] = useState(false)

  // Deep link: /?c=<conversationId> opens that chat (used by the admin panel).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('c')
    if (!id) return
    fetch(`/api/conversations/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return
        setContact(d.contact)
        setConversation({ ...d.conversation, last_message: null, message_count: 0 })
      })
      .catch(() => {})
  }, [])

  function openConversation(c: Contact, conv: Conversation) {
    setContact(c)
    setConversation(conv)
    window.history.replaceState(null, '', `/?c=${conv.id}`)
  }

  function closeConversation() {
    setContact(null)
    setConversation(null)
    window.history.replaceState(null, '', '/')
  }

  return (
    <div className="flex h-screen bg-gray-100">
      <div className="w-80 bg-white border-r border-gray-200 flex flex-col shadow-md">
        {/* The admin link is a small tab inside the header, sitting on its bottom edge. */}
        <div className="relative px-4 pt-4 pb-10 bg-teal-700 text-white">
          <h1 className="text-lg font-bold tracking-tight">Airtribe</h1>
          <p className="text-xs text-teal-200 mt-0.5">Sales & Support Bot</p>
          <Link
            href="/admin"
            title="Leads · Tickets · Outbound nudges"
            className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-t-lg bg-white px-4 py-1.5 text-xs text-teal-800 transition-colors hover:bg-teal-50"
          >
            Click here to visit the <span className="font-semibold underline underline-offset-2">Admin dashboard</span> →
          </Link>
        </div>
        <ContactPicker
          selectedContactId={contact?.id}
          selectedConvId={conversation?.id}
          refreshKey={refreshKey}
          onSelectConversation={openConversation}
          onNewChat={() => setShowNewChat(true)}
        />
      </div>

      <div className="relative flex-1 flex flex-col">
        {showNewChat && (
          <NewChatModal
            onClose={() => setShowNewChat(false)}
            onOpened={(c, conv) => {
              setShowNewChat(false)
              openConversation(c, conv)
              setRefreshKey((k) => k + 1)
            }}
          />
        )}
        {contact && conversation ? (
          <ChatWindow
            key={conversation.id}
            contact={contact}
            conversation={conversation}
            onBack={closeConversation}
            onActivity={() => setRefreshKey((k) => k + 1)}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            <div className="text-center">
              <div className="w-20 h-20 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10 text-teal-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <p className="text-gray-600 font-medium">Select a conversation</p>
              <p className="text-sm text-gray-400 mt-1">or click + New Chat to start one</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
