import { useTranslation } from 'react-i18next'
import type { LLMProviderCatalog } from '../api/coach'
import { providerLabel } from '../i18n/labels'
import type { LLMConfig } from '../llmConfig'

interface LLMProviderFieldsProps {
  catalog: LLMProviderCatalog
  value: LLMConfig
  // Each form decides what a provider change keeps (key, model and URL belong to one provider).
  onProviderChange: (provider: string) => void
  onChange: (field: 'api_key' | 'model' | 'base_url', value: string) => void
  // A key is already saved for this provider (the profile's settings): the field may stay blank to keep it.
  keySaved?: boolean
}

// The fields of an LLM configuration, built from the backend's catalog: the provider and, when it calls an
// LLM, its key, model and URL (blank model or URL use the provider's default). Shared by the tab's settings
// dialog and the profile's form.
export default function LLMProviderFields({ catalog, value, onProviderChange, onChange, keySaved = false }: LLMProviderFieldsProps) {
  const { t } = useTranslation()
  const defaults = catalog.providers[value.provider]

  return (
    <>
      <label>
        {t('llm.provider')}
        <select value={value.provider} onChange={e => onProviderChange(e.target.value)}>
          {Object.entries(catalog.providers).map(([id, { label }]) => (
            <option key={id} value={id}>{providerLabel(t, id, label)}</option>
          ))}
        </select>
      </label>

      {defaults.uses_llm ? (
        <>
          <label>
            {t('llm.apiKey')}
            <input
              type="password"
              autoComplete="off"
              required={defaults.requires_api_key && !keySaved}
              value={value.api_key}
              onChange={e => onChange('api_key', e.target.value)}
              placeholder={t(
                !defaults.requires_api_key ? 'llm.apiKeyNotNeeded' : keySaved ? 'llm.apiKeySaved' : 'llm.apiKeyPlaceholder'
              )}
            />
          </label>
          <label>
            {t('llm.model')}
            <input value={value.model} onChange={e => onChange('model', e.target.value)} placeholder={defaults.model} />
          </label>
          <label>
            {t('llm.baseUrl')}
            <input
              type="url"
              value={value.base_url}
              onChange={e => onChange('base_url', e.target.value)}
              placeholder={defaults.base_url}
            />
          </label>
        </>
      ) : (
        <p className="message system">{t('llm.promptOnly')}</p>
      )}
    </>
  )
}
