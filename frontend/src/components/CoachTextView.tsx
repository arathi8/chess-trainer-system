import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import CoachMarkdown from './CoachMarkdown'
import type { PgnPlayable } from './CoachMarkdown'
import type { PgnMoveRef } from '../pgnLinks'
import type { CoachTexts } from '../useCoachTexts'

interface CoachTextViewProps {
  texts: CoachTexts
  textKey: string
  // Shown while the coach writes; omitted when the panel shows it otherwise (a busy button).
  loadingLabel?: string
  retryLabel?: string
  // Asks the coach again, when its answer failed.
  onRetry: () => void
  onConfigureLLM: () => void
  playable: PgnPlayable
  onPlayMove: (move: PgnMoveRef) => void
  // The text's sections open and close (the report).
  sections?: boolean
}

// One text of the coach: its progress, the text (moves it cites in PGN are links), or the error with a way
// out. A text written in another language is translated when it is on screen, so switching languages only
// translates what the user is looking at.
export default function CoachTextView({
  texts,
  textKey,
  loadingLabel,
  retryLabel,
  onRetry,
  onConfigureLLM,
  playable,
  onPlayMove,
  sections = false
}: CoachTextViewProps) {
  const { t } = useTranslation()
  const view = texts.view(textKey)
  const { translate } = texts

  // Not after a failed translation: the user retries it from the error.
  const translationDue = view.untranslated && !view.translating && view.failed !== 'translation'
  useEffect(() => {
    if (translationDue) translate(textKey)
  }, [translationDue, textKey, translate])

  return (
    <>
      {view.loading && loadingLabel && <p className="message system" style={{ color: '#d0af68' }}>{loadingLabel}</p>}
      {view.translating && <p className="message system">{t('coach.translating')}</p>}
      {view.text && !view.loading && (
        <div className="message markdown-body">
          <CoachMarkdown text={view.text} playable={playable} onPlayMove={onPlayMove} sections={sections} />
        </div>
      )}
      {view.error && !view.loading && !view.translating && (
        <div className="report-error">
          <p>⚠️ {view.error}</p>
          <div>
            <button className="outline-btn" onClick={onConfigureLLM}>{t('llm.title')}</button>
            <button className="outline-btn" onClick={() => (view.failed === 'translation' ? translate(textKey) : onRetry())}>
              {retryLabel ?? t('coach.tryAgain')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
