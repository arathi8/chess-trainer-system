import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchCoachTranslation } from './api/coach'
import { errorText } from './api/client'
import { LANGUAGES, currentLanguage } from './i18n'
import type { Language } from './i18n'
import type { LLMConfig } from './llmConfig'

// One text the coach writes (a move's explanation, the report, an opening's presentation), kept per language:
// going back to a language already shown costs no new request.
interface CoachTextState {
  texts: Partial<Record<Language, string>>
  loading: 'answer' | 'translation' | null
  // What failed last, so "try again" repeats it.
  failed: 'answer' | 'translation' | null
  error: string | null
}

// What a panel shows for one text, in the interface's language.
export interface CoachTextView {
  // In the interface's language or, while it is translated (or if that failed), in the one it was written in.
  text: string | null
  // `text` is not in the interface's language yet: a translation is due.
  untranslated: boolean
  loading: boolean
  translating: boolean
  failed: 'answer' | 'translation' | null
  error: string | null
}

const EMPTY: CoachTextState = { texts: {}, loading: null, failed: null, error: null }

// The coach's texts of a screen. `request` asks for one in the current language; a panel showing a text that
// exists only in another language calls `translate` (see CoachTextView), so only what is on screen is
// translated, once per language. With the prompt-only provider (`promptOnly`) the texts are prompts: they are
// not translated but asked for again, which gives the same prompt asking for an answer in the new language.
// A text is written by a function of the LLM settings, called with the current ones each time it is asked, so
// asking again (another language, or after the settings change) never reuses settings no longer in force.
export type CoachWriter = (llm: LLMConfig | null) => Promise<string>

export function useCoachTexts(llmConfig: LLMConfig | null, promptOnly = false) {
  // Re-renders the screen when the language changes.
  useTranslation()
  const language = currentLanguage()
  const [entries, setEntries] = useState<Record<string, CoachTextState>>({})
  // The latest entries for `translate`, which is stable (panels call it from an effect).
  const entriesRef = useRef(entries)
  useLayoutEffect(() => {
    entriesRef.current = entries
  })
  // Translations under way, per text and language: a panel rendering again before the answer must not
  // ask twice.
  const inFlightRef = useRef(new Set<string>())
  // How each text was asked for, to ask again in another language when the texts are prompts.
  const writersRef = useRef(new Map<string, CoachWriter>())
  const llmConfigRef = useRef(llmConfig)
  useLayoutEffect(() => {
    llmConfigRef.current = llmConfig
  })

  const update = useCallback(
    (key: string, change: (state: CoachTextState) => CoachTextState) =>
      setEntries(prev => ({ ...prev, [key]: change(prev[key] ?? EMPTY) })),
    []
  )

  // Asks the coach for a text in the current language; the answer is kept in the language it was asked in.
  // `llm` overrides the settings for a caller that has just changed them (the screen has not re-rendered yet).
  const request = useCallback((key: string, write: CoachWriter, llm: LLMConfig | null = llmConfigRef.current) => {
    writersRef.current.set(key, write)
    const asked = currentLanguage()
    update(key, state => ({ ...state, loading: 'answer', failed: null, error: null }))
    write(llm)
      .then(text => update(key, state => ({ ...state, texts: { ...state.texts, [asked]: text }, loading: null })))
      .catch(err => {
        console.error('Coach error:', err)
        update(key, state => ({ ...state, loading: null, failed: 'answer', error: errorText(err) }))
      })
  }, [update])

  // Translates a text written in another language into the current one.
  const translate = useCallback(
    (key: string) => {
      const target = currentLanguage()
      const state = entriesRef.current[key] ?? EMPTY
      const source = LANGUAGES.map(other => state.texts[other]).find(Boolean)
      const flight = `${key}|${target}`
      if (!source || state.texts[target] || state.loading || inFlightRef.current.has(flight)) return

      // A prompt is not translated: the prompt in the new language is asked for.
      const write = writersRef.current.get(key)
      if (promptOnly && write) return request(key, write)

      inFlightRef.current.add(flight)
      update(key, current => ({ ...current, loading: 'translation', failed: null, error: null }))
      fetchCoachTranslation(source, llmConfig)
        .then(text => update(key, current => ({ ...current, texts: { ...current.texts, [target]: text }, loading: null })))
        .catch(err => {
          console.error('Coach translation error:', err)
          update(key, current => ({ ...current, loading: null, failed: 'translation', error: errorText(err) }))
        })
        .finally(() => inFlightRef.current.delete(flight))
    },
    [llmConfig, promptOnly, request, update]
  )

  // When the LLM settings change (e.g. the user configures one after the coach said none was set), the texts
  // that failed are asked for again with the new ones.
  const settings = JSON.stringify([llmConfig, promptOnly])
  const settingsRef = useRef(settings)
  useEffect(() => {
    if (settingsRef.current === settings) return
    settingsRef.current = settings
    for (const [key, state] of Object.entries(entriesRef.current)) {
      const write = writersRef.current.get(key)
      if (state.failed === 'answer' && !state.loading && write) request(key, write, llmConfig)
    }
  }, [settings, llmConfig, request])

  const view = (key: string): CoachTextView => {
    const state = entries[key] ?? EMPTY
    const own = state.texts[language] ?? null
    const other = LANGUAGES.map(lang => state.texts[lang]).find(Boolean) ?? null
    return {
      text: own ?? other,
      untranslated: own === null && other !== null,
      loading: state.loading === 'answer',
      translating: state.loading === 'translation',
      failed: state.failed,
      error: state.error
    }
  }

  return { view, request, translate }
}

export type CoachTexts = ReturnType<typeof useCoachTexts>
