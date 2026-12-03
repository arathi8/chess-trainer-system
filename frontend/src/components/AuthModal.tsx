import { useState } from 'react'
import type { FormEvent } from 'react'
import Modal from './Modal'
import { login, register } from '../api/account'
import type { UserProfile } from '../api/account'

type AuthMode = 'login' | 'register'

interface AuthModalProps {
  onAuthenticated: (user: UserProfile) => void
  onCancel: () => void
}

export default function AuthModal({ onAuthenticated, onCancel }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [realName, setRealName] = useState('')
  const [age, setAge] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isRegister = mode === 'register'

  const switchMode = () => {
    setMode(isRegister ? 'login' : 'register')
    setError(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const user = isRegister
        ? await register({
            username: username.trim(),
            real_name: realName.trim(),
            age: Number(age),
            email: email.trim(),
            password
          })
        : await login(email.trim(), password)
      onAuthenticated(user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir. Tente novamente.')
      setSubmitting(false)
    }
  }

  return (
    <Modal
      eyebrow="CONTA"
      title={isRegister ? 'Criar conta' : 'Entrar'}
      description={
        isRegister
          ? 'Crie um perfil para guardar seu histórico de partidas e adicionar amigos.'
          : 'Entre com seu email e senha para acessar seu perfil.'
      }
      onCancel={onCancel}
    >
      <form className="settings-form" onSubmit={handleSubmit}>
        {isRegister && (
          <>
            <label>
              Nome de jogador
              <input
                required
                pattern="[A-Za-z0-9_]{3,20}"
                title="De 3 a 20 caracteres: letras, números e _"
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="ex.: magnus_fan"
              />
            </label>
            <label>
              Nome real
              <input
                required
                maxLength={120}
                autoComplete="name"
                value={realName}
                onChange={e => setRealName(e.target.value)}
              />
            </label>
            <label>
              Idade
              <input
                required
                type="number"
                min={5}
                max={120}
                value={age}
                onChange={e => setAge(e.target.value)}
              />
            </label>
          </>
        )}

        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </label>

        <label>
          Senha
          <input
            required
            type="password"
            minLength={isRegister ? 8 : undefined}
            maxLength={128}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder={isRegister ? 'Mínimo de 8 caracteres' : undefined}
          />
        </label>

        {error && <div className="form-error" role="alert">⚠️ {error}</div>}

        <button type="submit" className="primary-action full" disabled={submitting}>
          {submitting ? 'Aguarde...' : isRegister ? 'Criar conta' : 'Entrar'}
        </button>
        <button type="button" className="outline-btn full" onClick={switchMode} disabled={submitting}>
          {isRegister ? 'Já tenho conta' : 'Criar uma conta'}
        </button>
      </form>
    </Modal>
  )
}
