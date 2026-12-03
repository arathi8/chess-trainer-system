import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'
import type { Language } from '../i18n'

interface LanguageSwitcherProps {
  language: Language
  onChange: (language: Language) => void
}

// PT | EN, docked bottom-right on every screen (the friends bar takes the bottom-left).
export default function LanguageSwitcher({ language, onChange }: LanguageSwitcherProps) {
  const { t } = useTranslation()
  return (
    <div className="language-switcher" role="group" aria-label={t('language.label')}>
      {LANGUAGES.map(option => (
        <button
          key={option}
          type="button"
          className={option === language ? 'active' : undefined}
          aria-pressed={option === language}
          title={t(`language.${option}`)}
          onClick={() => onChange(option)}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
