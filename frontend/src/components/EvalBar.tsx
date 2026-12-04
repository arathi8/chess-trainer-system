import { useTranslation } from 'react-i18next'
import type { Color } from '../api/types'
import { evaluationBar } from '../chess/utils'
import { evaluationLabel } from '../i18n/labels'

interface EvalBarProps {
  // Stockfish's evaluation of the position shown, as the engine writes it (White's point of view).
  evaluation: string
  fen: string
  orientation: Color
}

// The evaluation bar beside the board, as on lichess and chess.com: White's share fills from White's side of the
// board, by the winning chances of the evaluation; the value shows at the end of the side that is better.
export default function EvalBar({ evaluation, fen, orientation }: EvalBarProps) {
  const { t } = useTranslation()
  const bar = evaluationBar(evaluation, fen)
  if (!bar) return null
  // The label sits on the better side's end (White's when level).
  const labelAtBottom = (bar.winner ?? 'white') === orientation
  return (
    <div
      className={`eval-bar${orientation === 'black' ? ' flipped' : ''}`}
      role="img"
      aria-label={t('evaluation.bar', { value: evaluationLabel(t, evaluation) })}
      title={t('evaluation.bar', { value: evaluationLabel(t, evaluation) })}
    >
      <div className="eval-bar-white" style={{ height: `${bar.white}%` }} />
      <span className={`eval-bar-label ${labelAtBottom ? 'bottom' : 'top'} ${bar.winner === 'black' ? 'on-black' : 'on-white'}`}>
        {bar.label}
      </span>
    </div>
  )
}
