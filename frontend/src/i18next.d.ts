import 'i18next'
import type { Messages } from './i18n/locales/pt'

// t() only accepts keys that exist in the Portuguese messages, and returns them typed.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: Messages }
  }
}
