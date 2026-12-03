import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { fetchLLMProviders } from '../api/coach'
import type { LLMProviderCatalog } from '../api/coach'
import type { LLMConfig } from '../llmConfig'
import { useTranslation } from 'react-i18next'
import { providerLabel } from '../i18n/labels'

const emptyConfig = (provider: string): LLMConfig => ({
  provider,
  api_key: '',
  model: '',
  base_url: ''
})

interface LLMSettingsFormProps {
  catalog: LLMProviderCatalog
  config: LLMConfig | null
  onSave: (config: LLMConfig | null) => void
}

function LLMSettingsForm({ catalog, config, onSave }: LLMSettingsFormProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<LLMConfig>(
    config && catalog.providers[config.provider]
      ? config
      : emptyConfig(catalog.default_provider)
  )
  const defaults = catalog.providers[draft.provider]

  const updateField = (field: 'api_key' | 'model' | 'base_url', value: string) => {
    setDraft(prev => ({ ...prev, [field]: value }))
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    onSave({
      provider: draft.provider,
      api_key: draft.api_key.trim(),
      model: draft.model.trim(),
      base_url: draft.base_url.trim()
    })
  }

  return (
    <form className="settings-form" onSubmit={handleSubmit}>
      <label>
        {t('llm.provider')}
        <select
          value={draft.provider}
          // Key, model and URL belong to one provider: never carry them over to another.
          onChange={e => setDraft(emptyConfig(e.target.value))}
        >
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
              required={defaults.requires_api_key}
              value={draft.api_key}
              onChange={e => updateField('api_key', e.target.value)}
              placeholder={t(defaults.requires_api_key ? 'llm.apiKeyPlaceholder' : 'llm.apiKeyNotNeeded')}
            />
          </label>

          <label>
            {t('llm.model')}
            <input
              value={draft.model}
              onChange={e => updateField('model', e.target.value)}
              placeholder={defaults.model}
            />
          </label>

          <label>
            {t('llm.baseUrl')}
            <input
              type="url"
              value={draft.base_url}
              onChange={e => updateField('base_url', e.target.value)}
              placeholder={defaults.base_url}
            />
          </label>
        </>
      ) : (
        <p className="message system">
          {t('llm.promptOnly')}
        </p>
      )}

      <button type="submit" className="primary-action full">
        {t('common.save')}
      </button>
      <button
        type="button"
        className="outline-btn full"
        onClick={() => onSave(null)}
      >
        {t('llm.remove')}
      </button>
    </form>
  )
}

interface LLMSettingsProps {
  config: LLMConfig | null
  // The logged-in user has settings saved in their profile, which apply when this tab has none.
  profileSaved?: boolean
  onSave: (config: LLMConfig | null) => void
  onCancel: () => void
}

export default function LLMSettings({ config, profileSaved = false, onSave, onCancel }: LLMSettingsProps) {
  const { t } = useTranslation()
  const [catalog, setCatalog] = useState<LLMProviderCatalog | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    fetchLLMProviders()
      .then(setCatalog)
      .catch(err => {
        console.error('LLM providers error:', err)
        setLoadFailed(true)
      })
  }, [])

  return (
    <Modal
      eyebrow={t('llm.eyebrow')}
      title={t('llm.title')}
      description={t('llm.description')}
      onCancel={onCancel}
    >
      {profileSaved && (
        <p className="message system">
          {t(config ? 'llm.tabOverridesProfile' : 'llm.profileInUse')}
        </p>
      )}
      {catalog ? (
        <LLMSettingsForm catalog={catalog} config={config} onSave={onSave} />
      ) : (
        <p className="message system">
          {t(loadFailed ? 'llm.providersFailed' : 'llm.loadingProviders')}
        </p>
      )}
    </Modal>
  )
}
