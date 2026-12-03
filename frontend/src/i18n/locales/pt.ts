// The interface in Portuguese. This file defines the keys: en.ts must have the same ones (it is typed by
// `Messages`), and t() only accepts keys that exist here (see ../i18next.d.ts).
export const pt = {
  language: {
    label: 'Idioma',
    pt: 'Português',
    en: 'English'
  }
}

export type Messages = typeof pt
