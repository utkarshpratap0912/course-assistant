'use client'

import { useEffect, useRef, useState } from 'react'
import { COUNTRIES } from '@/lib/country-codes'
import type { Contact, Conversation } from '@/lib/ui-types'

interface Props {
  onClose: () => void
  onOpened: (contact: Contact, conv: Conversation) => void
}

export default function NewChatModal({ onClose, onOpened }: Props) {
  const [name, setName] = useState('')
  const [iso, setIso] = useState('IN')
  const [number, setNumber] = useState('')
  const [errors, setErrors] = useState<{ name?: string; phone?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)

  const country = COUNTRIES.find((c) => c.iso === iso) ?? COUNTRIES[0]

  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function validate() {
    const next: typeof errors = {}
    if (!name.trim()) next.name = 'Name is required'
    const digits = number.replace(/\D/g, '').replace(/^0+/, '')
    if (!digits) next.phone = 'Mobile number is required'
    else if (digits.length < country.min || digits.length > country.max) {
      const len = country.min === country.max ? `${country.min}` : `${country.min}–${country.max}`
      next.phone = `Enter a ${len}-digit number for ${country.name}`
    } else if (country.iso === 'IN' && !/^[6-9]/.test(digits)) {
      next.phone = 'Indian mobile numbers start with 6, 7, 8 or 9'
    }
    setErrors(next)
    return Object.keys(next).length === 0 ? digits : null
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const digits = validate()
    if (!digits) return
    setBusy(true)
    try {
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: `+${country.dial}${digits}` }),
      })
      const d = await res.json()
      if (!res.ok) {
        setErrors({ form: typeof d.error === 'string' ? d.error : 'Could not open chat' })
        return
      }
      const contact = d.contact as Contact
      const convRes = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_id: contact.id }),
      })
      const cd = await convRes.json()
      if (!convRes.ok) {
        setErrors({ form: typeof cd.error === 'string' ? cd.error : 'Could not start a conversation' })
        return
      }
      onOpened(contact, cd.conversation)
    } catch {
      setErrors({ form: 'Network error. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  const inputBase =
    'w-full border rounded-lg px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-400'

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-black/30 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-teal-700 text-white">
          <h2 id="new-chat-title" className="text-base font-semibold">Who&apos;s chatting?</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-white/80 hover:text-white text-xl leading-none">
            ×
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label htmlFor="nc-name" className="block text-sm font-medium text-gray-700 mb-1">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              id="nc-name"
              ref={nameRef}
              className={`${inputBase} ${errors.name ? 'border-red-400' : 'border-gray-300'}`}
              placeholder="Enter your name"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="nc-phone" className="block text-sm font-medium text-gray-700 mb-1">
              Mobile number <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              {/* Shows "IN +91"; the native select (invisible, on top) gives the full country list. */}
              <div className="relative shrink-0">
                <div
                  className={`flex items-center gap-1 h-full border rounded-lg px-3 text-sm text-gray-900 bg-gray-50 ${
                    errors.phone ? 'border-red-400' : 'border-gray-300'
                  }`}
                >
                  <span className="text-xs font-semibold text-gray-500">{country.iso}</span>
                  <span>+{country.dial}</span>
                  <svg className="w-3 h-3 text-gray-500" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                    <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                  </svg>
                </div>
                <select
                  aria-label="Country code"
                  value={iso}
                  onChange={(e) => setIso(e.target.value)}
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.iso} value={c.iso}>
                      {c.name} (+{c.dial})
                    </option>
                  ))}
                </select>
              </div>
              <input
                id="nc-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                className={`${inputBase} ${errors.phone ? 'border-red-400' : 'border-gray-300'}`}
                placeholder="Enter your mobile number"
                value={number}
                maxLength={16}
                onChange={(e) => setNumber(e.target.value.replace(/[^\d\s-]/g, ''))}
              />
            </div>
            {errors.phone ? (
              <p className="mt-1 text-xs text-red-600">{errors.phone}</p>
            ) : (
              <p className="mt-1 text-xs text-gray-500">A number we already know reopens that person&apos;s chats.</p>
            )}
          </div>

          {errors.form && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{errors.form}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-100 bg-gray-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 rounded-lg hover:bg-gray-200 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50 transition-colors"
          >
            {busy ? 'Opening…' : 'Start Chat'}
          </button>
        </div>
      </form>
    </div>
  )
}
