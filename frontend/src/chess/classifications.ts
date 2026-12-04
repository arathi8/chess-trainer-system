// The engine's move classifications (backend engine_service), from best to worst, with how the interface
// shows each: the colour and annotation glyph of the move in the list, and the class of its counter in the
// statistics. Their names are translated under `classification.<id>`.
export const CLASSIFICATIONS = [
  { code: 'Best Move', id: 'best', glyph: '!', moveClass: 'move-best', countClass: 'great' },
  { code: 'Good Move', id: 'good', glyph: '', moveClass: 'move-good', countClass: 'best' },
  { code: 'Inaccuracy', id: 'inaccuracy', glyph: '?!', moveClass: 'move-inaccuracy', countClass: 'inaccuracy' },
  { code: 'Mistake', id: 'mistake', glyph: '?', moveClass: 'move-mistake', countClass: 'mistake' },
  { code: 'Blunder', id: 'blunder', glyph: '??', moveClass: 'move-blunder', countClass: 'blunder' }
] as const

export type Classification = (typeof CLASSIFICATIONS)[number]

export const classificationOf = (code: string): Classification | undefined =>
  CLASSIFICATIONS.find(classification => classification.code === code)
