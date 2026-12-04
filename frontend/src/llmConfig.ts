// Field names match the BYOK fields of the /api/coach requests.
export interface LLMConfig {
  provider: string
  api_key: string
  model: string
  base_url: string
}

// The provider that calls no LLM: the coach's answer is the prompt it would have sent (backend llm_service).
export const PROMPT_ONLY_PROVIDER = 'prompt'

const STORAGE_KEY = 'chesstrainer.llm-config'

// sessionStorage keeps the API key off the disk: it survives a reload, not closing the tab.
export function loadLLMConfig(): LLMConfig | null {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY)
    return stored ? JSON.parse(stored) : null
  } catch {
    return null
  }
}

export function saveLLMConfig(config: LLMConfig | null) {
  try {
    if (config) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    } else {
      sessionStorage.removeItem(STORAGE_KEY)
    }
  } catch (err) {
    console.error('Could not persist LLM settings:', err)
  }
}
