'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Voice typing with the browser's built-in Web Speech API: no model, no API key.
// Supported in Chrome, Edge and Safari (not Firefox). Note that Chrome/Edge send the
// audio to their own cloud speech service to transcribe it.

// Minimal types: the Web Speech API is not in TypeScript's DOM lib.
interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
interface SpeechEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface SpeechErrorEvent { error: string }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: SpeechEvent) => void) | null
  onerror: ((e: SpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function getCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it from the icon in the address bar to use voice typing.',
  'service-not-allowed': 'Voice typing is not available in this browser.',
  'audio-capture': 'No microphone was found.',
  network: "Voice typing needs an internet connection (the browser's speech service is online).",
}

/**
 * `onText(text)` is called with the live transcript (interim words included) for the
 * current recording, so the caller can show it in the input as the person speaks.
 */
export function useSpeech(onText: (text: string) => void, lang = 'en-IN') {
  const [supported] = useState(() => getCtor() !== null)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const rec = useRef<Recognition | null>(null)
  const onTextRef = useRef(onText)
  useEffect(() => {
    onTextRef.current = onText
  })

  const stop = useCallback(() => rec.current?.stop(), [])

  const start = useCallback(() => {
    const Ctor = getCtor()
    if (!Ctor || rec.current) return
    const r = new Ctor()
    r.lang = lang
    r.continuous = true      // keep listening through pauses until stopped
    r.interimResults = true  // stream words as they are recognised

    let finalText = ''
    r.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const piece = e.results[i][0].transcript
        if (e.results[i].isFinal) finalText += piece
        else interim += piece
      }
      onTextRef.current((finalText + interim).replace(/\s+/g, ' ').trim())
    }
    r.onerror = (e) => {
      // "no-speech" and "aborted" are normal endings, not errors worth showing.
      if (e.error !== 'no-speech' && e.error !== 'aborted') setError(ERRORS[e.error] ?? `Voice typing stopped (${e.error}).`)
    }
    r.onend = () => {
      rec.current = null
      setListening(false)
    }

    setError('')
    try {
      r.start()
      rec.current = r
      setListening(true)
    } catch {
      setError('Could not start voice typing. Please try again.')
    }
  }, [lang])

  // Stop the microphone if the chat closes mid-recording.
  useEffect(() => () => rec.current?.abort(), [])

  return { supported, listening, error, clearError: () => setError(''), start, stop }
}
