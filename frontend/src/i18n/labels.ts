import type { TFunction } from 'i18next'
import { classificationOf } from '../chess/classifications'
import type { Color } from '../api/types'
import { pt } from './locales/pt'

// Translations of the codes the backend sends (colours, classifications, phases, error themes, evaluations). A code
// the interface does not know is shown as it came.

export function colorLabel(t: TFunction, color: Color): string {
  return t(color === 'white' ? 'common.white' : 'common.black')
}

export function classificationLabel(t: TFunction, code: string): string {
  const classification = classificationOf(code)
  return classification ? t(`classification.${classification.id}`) : code
}

export function phaseLabel(t: TFunction, code: string): string {
  return Object.hasOwn(pt.phase, code) ? t(`phase.${code as keyof typeof pt.phase}`) : code
}

export function tagLabel(t: TFunction, code: string): string {
  return Object.hasOwn(pt.tag, code) ? t(`tag.${code as keyof typeof pt.tag}`) : code
}

// An evaluation as the engine writes it ("+0.35 pawns", "Mate in -3 moves"), short: "+0.35", "Mate em -3".
export function evaluationLabel(t: TFunction, evaluation: string): string {
  const mate = /^Mate in (-?\d+) moves?$/.exec(evaluation)
  return mate ? t('evaluation.mate', { moves: Number(mate[1]) }) : evaluation.replace(/ pawns?$/, '')
}

// The name of an LLM provider: the backend's (a brand, e.g. "Gemini"), except the prompt-only one, which is
// described in the interface's language.
export function providerLabel(t: TFunction, id: string, label: string): string {
  return id === 'prompt' ? t('llm.promptOnlyProvider') : label
}
