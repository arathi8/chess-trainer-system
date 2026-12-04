import type { TFunction } from 'i18next'
import { classificationOf } from '../chess/classifications'
import type { Category, Color } from '../api/types'
import type { LearningPath, PathStage } from '../api/learningPath'
import { pt } from './locales/pt'
import { PROMPT_ONLY_PROVIDER } from '../llmConfig'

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
  return id === PROMPT_ONLY_PROVIDER ? t('llm.promptOnlyProvider') : label
}

export function categoryLabel(t: TFunction, category: Category): string {
  return t(`path.category.${category}`)
}

export function stageLabel(t: TFunction, stage: PathStage): string {
  return t(`path.stage.${stage}`)
}

// Where the user is in their cycle, in one sentence: the current stage and its progress.
export function stageProgressLabel(t: TFunction, path: LearningPath): string {
  const current = path.stages.find(stage => stage.stage === path.current_stage)
  const counts = { progress: current?.progress ?? 0, target: current?.target ?? 0 }
  return t(`path.progress.${path.current_stage}`, counts)
}

// The action the path proposes now, as its button says it.
export function nextStepLabel(t: TFunction, path: LearningPath): string {
  const { next } = path
  switch (next.kind) {
    case 'assessment':
      return t(path.assessments > 0 ? 'path.next.reassessment' : 'path.next.assessment')
    case 'repertoire':
      return next.opening && next.color
        ? t('path.next.repertoire', { opening: next.opening, color: colorLabel(t, next.color) })
        : t('path.next.repertoireCatalog')
    case 'coached':
      return t('path.next.coached')
    case 'review_own':
      return t('path.next.reviewOwn')
    case 'review_famous':
      return t('path.next.reviewFamous', { name: path.recommendations.famous_game?.name ?? '' })
    case 'play':
      return t('path.next.play')
  }
}

// What a famous game teaches (backend famous_games_service.THEMES).
export function themeLabel(t: TFunction, code: string): string {
  return Object.hasOwn(pt.path.theme, code) ? t(`path.theme.${code as keyof typeof pt.path.theme}`) : code
}
