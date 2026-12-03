import type { ReactNode, Ref } from 'react'
import CoachTextView from './CoachTextView'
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
  onPlayMove
}: MoveCoachPanelProps) {
  const view = texts.view(textKey)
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
      <CoachTextView
        texts={texts}
        textKey={textKey}
        onRetry={onAsk}
        onConfigureLLM={onConfigureLLM}
        playable={playable}
        onPlayMove={onPlayMove}
      />
    </div>
  )
}
