import type { ReactNode, Ref } from 'react'
import CoachTextView from './CoachTextView'
import { ChevronDown } from './icons'
import type { PgnPlayable } from './CoachMarkdown'
import type { PgnMoveRef } from '../pgnLinks'
import type { CoachTexts } from '../useCoachTexts'

interface MoveCoachPanelProps {
  eyebrow: string
  // The move being explained ("Move selected: 5... a6 (yours)").
  target: ReactNode
  askLabel: string
  // The button's label while the coach writes.
  thinkingLabel: string
  texts: CoachTexts
  textKey: string
  onAsk: () => void
  disabled?: boolean
  // Shown under the button (e.g. the opponent's moves still being classified).
  notice?: ReactNode
  leaving?: boolean
  panelRef?: Ref<HTMLDivElement>
  onConfigureLLM: () => void
  playable: PgnPlayable
  onPlayMove: (move: PgnMoveRef) => void
  // Once written, the text is a part that opens and closes, titled `expandable`, with its sections opening and
  // closing inside (the move's explanation, "why this move?"); without it, the text shows as it is.
  expandable?: string
}

// The coach's explanation of one move, in every mode: "explain the selected move" after a game, "why this
// move?" in the repertoire. Each mode passes its request and labels; the panel is the same.
export default function MoveCoachPanel({
  eyebrow,
  target,
  askLabel,
  thinkingLabel,
  texts,
  textKey,
  onAsk,
  disabled = false,
  notice,
  leaving = false,
  panelRef,
  onConfigureLLM,
  playable,
  onPlayMove,
  expandable
}: MoveCoachPanelProps) {
  const view = texts.view(textKey)
  const coachText = (
    <CoachTextView
      texts={texts}
      textKey={textKey}
      onRetry={onAsk}
      onConfigureLLM={onConfigureLLM}
      playable={playable}
      onPlayMove={onPlayMove}
      sections={Boolean(expandable)}
    />
  )
  return (
    <div className={`move-coach${leaving ? ' leaving' : ''}`} ref={panelRef}>
      <span className="eyebrow small">{eyebrow}</span>
      <p className="move-coach-target">{target}</p>
      {!view.text && !view.error && (
        <button className="outline-btn move-coach-btn" onClick={onAsk} disabled={disabled || view.loading}>
          {view.loading ? thinkingLabel : askLabel}
        </button>
      )}
      {notice}
      {expandable && view.text ? (
        <details className="report-section coach-panel-text" open>
          <summary>
            <span>{expandable}</span>
            <ChevronDown />
          </summary>
          <div className="report-section-body">{coachText}</div>
        </details>
      ) : (
        coachText
      )}
    </div>
  )
}
