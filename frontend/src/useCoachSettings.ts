import { useCallback, useEffect, useState } from 'react'
import { fetchLLMSettings } from './api/account'
import type { LLMSettings, UserProfile } from './api/account'
import { PROMPT_ONLY_PROVIDER } from './llmConfig'
import type { LLMConfig } from './llmConfig'

// Where the coach's LLM settings come from: this tab's own settings (sent with each request, they win),
// the logged-in user's saved ones (the backend uses them when a request carries none), or nowhere.
export type CoachSource = 'session' | 'profile' | null

export interface CoachSettings {
  source: CoachSource
  // The user has settings saved in their profile (in use unless this tab has its own).
  profileSaved: boolean
  // The settings in use are the prompt-only provider: the coach's texts are prompts, not answers.
  promptOnly: boolean
}

// The user's saved LLM settings (never the key itself: only whether one is saved) and what the coach uses.
// `saved` is undefined while they load.
export function useCoachSettings(user: UserProfile | null, llmConfig: LLMConfig | null) {
  const userId = user?.id
  // Kept with the user they belong to, so another login never sees the previous user's settings.
  const [stored, setStored] = useState<{ userId: number; settings: LLMSettings | null } | null>(null)

  useEffect(() => {
    if (userId === undefined) return
    let cancelled = false
    fetchLLMSettings()
      .then(settings => {
        if (!cancelled) setStored({ userId, settings })
      })
      .catch(err => {
        console.error('Could not load the saved LLM settings:', err)
        if (!cancelled) setStored({ userId, settings: null })
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const saved = userId === undefined ? null : stored?.userId === userId ? stored.settings : undefined

  // Called by the profile page after saving or removing the settings.
  const setSaved = useCallback(
    (settings: LLMSettings | null) => {
      if (userId !== undefined) setStored({ userId, settings })
    },
    [userId]
  )

  const provider = llmConfig ? llmConfig.provider : saved?.provider
  const coach: CoachSettings = {
    source: llmConfig ? 'session' : saved ? 'profile' : null,
    profileSaved: Boolean(saved),
    promptOnly: provider === PROMPT_ONLY_PROVIDER
  }

  return { saved, setSaved, coach }
}
