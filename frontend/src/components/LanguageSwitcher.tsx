import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'
import { useLanguageContext } from '../i18n/useLanguage'

// PT | EN, in the header of every screen.
export default function LanguageSwitcher() {
  const { t } = useTranslation()
  const { language, changeLanguage } = useLanguageContext()
  return (
    <div className="language-switcher" role="group" aria-label={t('language.label')}>
      {LANGUAGES.map(option => (
        <button
          key={option}
          type="button"
          className={option === language ? 'active' : undefined}
          aria-pressed={option === language}
          title={t(`language.${option}`)}
          onClick={() => changeLanguage(option)}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
