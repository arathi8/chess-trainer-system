import type { ReactNode } from 'react'
import type { GameStats, OpeningInfo } from '../api/report'
import { useTranslation } from 'react-i18next'
import { AccuracyCard, ClassificationCounts } from './StatsSummary'
import { phaseLabel, tagLabel } from '../i18n/labels'

function OpeningCard({ opening }: { opening: OpeningInfo }) {
  const { t } = useTranslation()
  const { deviation } = opening
  let theoryNote = t('report.neverLeftTheory')
  if (deviation) {
    const move = `${deviation.move_number} ${deviation.san}`
    theoryNote = deviation.kind === 'end_of_theory'
      ? t('report.theoryEnds', { move })
      : t(deviation.by === 'user' ? 'report.userLeft' : 'report.opponentLeft', { move, theory: deviation.theory_moves.join(', ') })
  }

  return (
    <div className="report-opening">
      <span>{opening.eco}</span>
      <b>{opening.name}</b>
      <small>{theoryNote}</small>
    </div>
  )
}

interface GameReportProps {
  result: string
  stats: GameStats | null
  statsLoading: boolean
  // The coach's narrative (a CoachTextView), shown under the stats once they are in.
  coach: ReactNode
  message: string | null
  onSelectMoment: (fen: string, ply: number) => void
}

export default function GameReport({
  result,
  stats,
  statsLoading,
  coach,
  message,
  onSelectMoment
}: GameReportProps) {
  const { t } = useTranslation()
  return (
    <div className="game-report">
      <span className="eyebrow small">{t('report.eyebrow')}</span>
      <h2 className="report-result">{result}</h2>

      {message && <p className="message system">{message}</p>}

      {statsLoading && !stats && (
        <p className="message system" style={{ color: '#d0af68' }}>
          {t('report.calculating')}
        </p>
      )}

      {stats && (
        <>
          <AccuracyCard
            label={t('report.accuracy')}
            accuracy={stats.accuracy}
            note={
              stats.analysed_moves < stats.total_user_moves
                ? t('report.analysed', { analysed: stats.analysed_moves, total: stats.total_user_moves })
                : undefined
            }
          />

          {stats.opening && <OpeningCard opening={stats.opening} />}

          <ClassificationCounts counts={stats.classification_counts} />

          {Object.keys(stats.phases).length > 0 && (
            <table className="report-phases">
              <thead>
                <tr><th>{t('report.phase')}</th><th>{t('report.moves')}</th><th>{t('report.accuracy')}</th><th>?! / ? / ??</th></tr>
              </thead>
              <tbody>
                {Object.entries(stats.phases).map(([phase, p]) => (
                  <tr key={phase}>
                    <td>{phaseLabel(t, phase)}</td>
                    <td>{p.moves}</td>
                    <td>{p.accuracy}%</td>
                    <td>{p.inaccuracies} / {p.mistakes} / {p.blunders}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {stats.key_moments.length > 0 && (
            <div className="report-moments">
              <span className="eyebrow small">{t('report.keyMoments')}</span>
              {stats.key_moments.map(km => (
                <button key={km.ply} onClick={() => onSelectMoment(km.fen, km.ply)} title={t('report.keyMomentTitle')}>
                  <b>{km.move_number} {km.san}</b>
                  <span>{t('report.keyMomentLoss', { loss: km.win_percent_loss, best: km.best_move })}</span>
                  {km.tags.length > 0 && (
                    <small>{km.tags.map(tag => tagLabel(t, tag)).join(' · ')}</small>
                  )}
                </button>
              ))}
            </div>
          )}

          {coach}
        </>
      )}
    </div>
  )
}
