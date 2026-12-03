import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import { en } from './locales/en'
import { pt } from './locales/pt'

// The languages of the interface, the coach (sent as Accept-Language) and the backend's error codes.
export const LANGUAGES = ['pt', 'en'] as const
export type Language = (typeof LANGUAGES)[number]
export const DEFAULT_LANGUAGE: Language = 'pt'

// The choice is remembered in this browser; without one, the browser's language picks (pt-BR → pt).
const STORAGE_KEY = 'chesstrainer.language'

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { pt: { translation: pt }, en: { translation: en } },
    supportedLngs: LANGUAGES,
    load: 'languageOnly',
    fallbackLng: DEFAULT_LANGUAGE,
    detection: { order: ['localStorage', 'navigator'], lookupLocalStorage: STORAGE_KEY, caches: ['localStorage'] },
    // React already escapes what it renders.
    interpolation: { escapeValue: false }
  })

export const currentLanguage = (): Language =>
  LANGUAGES.find(language => language === i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE

const syncDocumentLanguage = () => {
  document.documentElement.lang = currentLanguage() === 'pt' ? 'pt-BR' : 'en'
}
syncDocumentLanguage()
i18n.on('languageChanged', syncDocumentLanguage)

export default i18n
