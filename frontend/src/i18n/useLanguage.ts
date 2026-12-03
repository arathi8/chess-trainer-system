import { createContext, useContext, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { updateProfile } from '../api/account'
import type { UserProfile } from '../api/account'
import { currentLanguage } from '.'
import type { Language } from '.'

// The interface language: this browser's choice, or the logged-in user's, which follows them across
// devices. A change made while logged in is saved in the profile.
export function useLanguage(user: UserProfile | null, onUserChange: (user: UserProfile) => void) {
  // Re-renders the caller when the language changes.
  const { i18n } = useTranslation()

  // A login (or a restored session) brings the language chosen on another device.
  const userLanguage = user?.language
  useEffect(() => {
    if (userLanguage && userLanguage !== currentLanguage()) void i18n.changeLanguage(userLanguage)
  }, [userLanguage, i18n])

  const changeLanguage = (next: Language) => {
    void i18n.changeLanguage(next)
    if (user && user.language !== next) {
      updateProfile({ language: next })
        .then(onUserChange)
        .catch(err => console.error('Could not save the language in the profile:', err))
    }
  }

  return { language: currentLanguage(), changeLanguage }
}

// The language and how to change it, for the switcher in every screen's header (provided by App).
export const LanguageContext = createContext<ReturnType<typeof useLanguage> | null>(null)

export function useLanguageContext() {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguageContext needs a LanguageContext provider')
  return value
}
