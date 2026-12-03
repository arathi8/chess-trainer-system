import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { deleteLLMSettings, saveLLMSettings } from '../api/account'
import type { LLMSettings } from '../api/account'
import { fetchLLMProviders } from '../api/coach'
import type { LLMProviderCatalog } from '../api/coach'

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Algo deu errado. Tente novamente.')

interface FormProps {
  catalog: LLMProviderCatalog
  saved: LLMSettings | null
  onSaved: (settings: LLMSettings | null) => void
}

function LLMSettingsForm({ catalog, saved, onSaved }: FormProps) {
  const [provider, setProvider] = useState(
    saved && catalog.providers[saved.provider] ? saved.provider : catalog.default_provider
  )
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(saved?.provider === provider ? saved.model : '')
  const [baseUrl, setBaseUrl] = useState(saved?.provider === provider ? saved.base_url : '')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const defaults = catalog.providers[provider]
  const keyIsSaved = saved?.provider === provider && saved.has_api_key

  // Key, model and URL belong to one provider: never carry them over to another.
  const changeProvider = (next: string) => {
    setProvider(next)
    setApiKey('')
    setModel(saved?.provider === next ? saved.model : '')
    setBaseUrl(saved?.provider === next ? saved.base_url : '')
    setMessage(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const result = await saveLLMSettings({
        provider,
        api_key: apiKey.trim(),
        model: model.trim(),
        base_url: baseUrl.trim()
      })
      onSaved(result)
      setApiKey('')
      setMessage({ ok: true, text: 'Configuração salva.' })
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    if (!window.confirm('Remover a configuração de LLM salva (inclusive a chave de API)?')) return
    setBusy(true)
    setMessage(null)
    try {
      await deleteLLMSettings()
      onSaved(null)
      setApiKey('')
      setModel('')
      setBaseUrl('')
      setMessage({ ok: true, text: 'Configuração removida.' })
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="settings-form" onSubmit={handleSubmit}>
      <label>
        Provedor
        <select value={provider} onChange={e => changeProvider(e.target.value)}>
          {Object.entries(catalog.providers).map(([id, { label }]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
      </label>

      {defaults.uses_llm ? (
        <>
          <label>
            Chave de API
            <input
              type="password"
              autoComplete="off"
              required={defaults.requires_api_key && !keyIsSaved}
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              placeholder={keyIsSaved ? 'Chave salva. Deixe em branco para manter' : 'Sua chave de API'}
            />
          </label>
          <label>
            Modelo
            <input value={model} onChange={e => setModel(e.target.value)} placeholder={defaults.model} />
          </label>
          <label>
            URL base
            <input
              type="url"
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder={defaults.base_url}
            />
          </label>
        </>
      ) : (
        <p className="message system">
          Nenhuma LLM será chamada: "Avaliar lance" exibirá o prompt gerado para você copiar.
        </p>
      )}

      {message && (
        <div className={message.ok ? 'form-success' : 'form-error'} role="status">{message.text}</div>
      )}

      <div className="form-actions">
        <button type="submit" className="primary-action" disabled={busy}>Salvar</button>
        {saved && (
          <button type="button" className="outline-btn" onClick={handleRemove} disabled={busy}>
            Remover configuração
          </button>
        )}
      </div>
    </form>
  )
}

interface LLMProfileSettingsProps {
  // Loaded by the app with the login (useCoachSettings), which the coach also reads; undefined while loading.
  saved: LLMSettings | null | undefined
  onSavedChange: (settings: LLMSettings | null) => void
}

export default function LLMProfileSettings({ saved, onSavedChange }: LLMProfileSettingsProps) {
  const [catalog, setCatalog] = useState<LLMProviderCatalog | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    fetchLLMProviders()
      .then(setCatalog)
      .catch(err => setLoadError(errorText(err)))
      .finally(() => setLoaded(true))
  }, [])

  return (
    <section className="profile-section">
      <span className="eyebrow small">TREINADOR</span>
      <h2>Configuração da LLM</h2>
      <p className="profile-meta">
        Guardada no servidor com a chave criptografada. Vale para todas as suas partidas quando você está
        logado. A configuração feita na partida, em "Configurar LLM", tem prioridade enquanto a aba estiver aberta.
      </p>

      {!loaded || saved === undefined ? (
        <p className="message system">Carregando...</p>
      ) : catalog ? (
        <LLMSettingsForm catalog={catalog} saved={saved} onSaved={onSavedChange} />
      ) : (
        <div className="form-error" role="alert">{loadError ?? 'Não foi possível carregar os provedores.'}</div>
      )}
    </section>
  )
}
