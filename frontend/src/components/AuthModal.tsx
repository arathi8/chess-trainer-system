import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import { errorText } from '../api/client'
import { login, register } from '../api/account'
import type { UserProfile } from '../api/account'

type AuthMode = 'login' | 'register'

interface AuthModalProps {
  onAuthenticated: (user: UserProfile) => void
  onCancel: () => void
}

export default function AuthModal({ onAuthenticated, onCancel }: AuthModalProps) {
  const { t } = useTranslation()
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
      setError(errorText(err))
      setSubmitting(false)
    }
  }

  return (
    <Modal
      eyebrow={t('auth.eyebrow')}
      title={t(isRegister ? 'auth.registerTitle' : 'auth.loginTitle')}
      description={t(isRegister ? 'auth.registerDescription' : 'auth.loginDescription')}
      onCancel={onCancel}
    >
      <form className="settings-form" onSubmit={handleSubmit}>
        {isRegister && (
          <>
            <label>
              {t('auth.username')}
              <input
                required
                pattern="[A-Za-z0-9_]{3,20}"
                title={t('auth.usernameHint')}
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder={t('auth.usernamePlaceholder')}
              />
            </label>
            <label>
              {t('auth.realName')}
              <input
                required
                maxLength={120}
                autoComplete="name"
                value={realName}
                onChange={e => setRealName(e.target.value)}
              />
            </label>
            <label>
              {t('auth.age')}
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
          {t('auth.email')}
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </label>

        <label>
          {t('auth.password')}
          <input
            required
            type="password"
            minLength={isRegister ? 8 : undefined}
            maxLength={128}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder={isRegister ? t('auth.passwordPlaceholder') : undefined}
          />
        </label>

        {error && <div className="form-error" role="alert">⚠️ {error}</div>}

        <button type="submit" className="primary-action full" disabled={submitting}>
          {submitting ? t('common.wait') : t(isRegister ? 'auth.register' : 'auth.login')}
        </button>
        <button type="button" className="outline-btn full" onClick={switchMode} disabled={submitting}>
          {t(isRegister ? 'auth.haveAccount' : 'auth.createAccount')}
        </button>
      </form>
    </Modal>
  )
}
