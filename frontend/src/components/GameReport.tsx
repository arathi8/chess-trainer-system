import type { ReactNode } from 'react'
import type { GameStats, KeyMoment, OpeningInfo } from '../api/report'
import type { Color } from '../api/types'
import { useTranslation } from 'react-i18next'
import { AccuracyCard, ClassificationCounts } from './StatsSummary'
import { ChevronDown } from './icons'
import { CLASSIFICATIONS } from '../chess/classifications'
import { phaseLabel, tagLabel } from '../i18n/labels'

// A studied game (one the user did not play): its report is on the game, not on one player. `stats` are those of
// `userColor`'s player (`user`), `opponentStats` the other's (null when none of their moves was analysed).
export interface StudyReport {
  userColor: Color
  user: string
  opponent: string
  opponentStats: GameStats | null
}

function OpeningCard({ opening, study }: { opening: OpeningInfo; study?: StudyReport }) {
  const { t } = useTranslation()
  const { deviation } = opening
  let theoryNote = t('report.neverLeftTheory')
  if (deviation) {
    const move = `${deviation.move_number} ${deviation.san}`
    theoryNote = deviation.kind === 'end_of_theory'
      ? t('report.theoryEnds', { move })
      : study
        ? t('report.playerLeft', { name: study[deviation.by], move, theory: deviation.theory_moves.join(', ') })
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

// A part of the report that opens and closes (a native <details>, so the keyboard and screen readers handle it),
// with an optional count beside its title. Only the summary stays always in view; the rest is one click away.
function ReportSection({ title, count, open = false, children }: { title: string; count?: number; open?: boolean; children: ReactNode }) {
  return (
    <details className="report-section" open={open}>
      <summary>
        <span>{title}</span>
        {count !== undefined && <small>{count}</small>}
        <ChevronDown />
      </summary>
      <div className="report-section-body">{children}</div>
    </details>
  )
}

// The key moments, each with the player who made it when the report is on both (a studied game).
function KeyMoments({ moments, onSelectMoment }: { moments: (KeyMoment & { player?: string })[]; onSelectMoment: (fen: string, ply: number) => void }) {
  const { t } = useTranslation()
  if (moments.length === 0) return null
  return (
    <div className="report-moments">
      {moments.map(km => (
        <button key={km.ply} onClick={() => onSelectMoment(km.fen, km.ply)} title={t('report.keyMomentTitle')}>
          <b>{km.move_number} {km.san}{km.player && <small className="report-moment-player"> · {km.player}</small>}</b>
          <span>{t('report.keyMomentLoss', { loss: km.win_percent_loss, best: km.best_move })}</span>
          {km.tags.length > 0 && (
            <small>{km.tags.map(tag => tagLabel(t, tag)).join(' · ')}</small>
          )}
        </button>
      ))}
    </div>
  )
}

// A studied game's numbers, side by side (White first), without grading either player.
function StudyComparison({ stats, study }: { stats: GameStats; study: StudyReport }) {
  const { t } = useTranslation()
  const sides = [
    { name: study.user, stats },
    { name: study.opponent, stats: study.opponentStats }
  ]
  if (study.userColor === 'black') sides.reverse()
  const cell = (value: number | null | undefined, suffix = '') => (value === null || value === undefined ? '—' : `${value}${suffix}`)
  return (
    <table className="report-phases report-comparison">
      <thead>
        <tr><th /><th>{sides[0].name}</th><th>{sides[1].name}</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>{t('report.accuracy')}</td>
          {sides.map(side => <td key={side.name}><b>{cell(side.stats?.accuracy, '%')}</b></td>)}
        </tr>
        {CLASSIFICATIONS.map(classification => (
          <tr key={classification.code}>
            <td>
              <span className={`tag ${classification.countClass}`} aria-hidden="true" /> {t(`classification.${classification.id}`)}
            </td>
            {sides.map(side => (
              <td key={side.name}>{side.stats ? side.stats.classification_counts[classification.code] ?? 0 : '—'}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface GameReportProps {
  result: string
  // A studied game: a neutral report on both players instead of one on the user's play.
  study?: StudyReport | false
  stats: GameStats | null
  statsLoading: boolean
  // The coach's narrative (a CoachTextView), shown under the stats once they are in.
  coach: ReactNode
  message: string | null
  // Under the message: a way to work out what is missing (stats that failed or are out of date).
  actions?: ReactNode
  // The evaluation graph (EvalGraph): it shows as soon as moves are analysed, before the stats; null without enough.
  graph?: ReactNode
  onSelectMoment: (fen: string, ply: number) => void
}

export default function GameReport({
  result,
  study,
  stats,
  statsLoading,
  coach,
  message,
  actions,
  graph,
  onSelectMoment
}: GameReportProps) {
  const { t } = useTranslation()
  // Both players' key moments, in the order they were played.
  const studyMoments = study && stats
    ? [
        ...stats.key_moments.map(km => ({ ...km, player: study.user })),
        ...(study.opponentStats?.key_moments ?? []).map(km => ({ ...km, player: study.opponent }))
      ].sort((a, b) => a.ply - b.ply)
    : null
  return (
    <div className="game-report">
      <span className="eyebrow small">{t('report.eyebrow')}</span>
      <h2 className="report-result">{result}</h2>

      {message && <p className="message system">{message}</p>}
      {actions}

      {statsLoading && !stats && (
        <p className="message system" style={{ color: '#d0af68' }}>
          {t('report.calculating')}
        </p>
      )}

      {/* The summary, always in view: the accuracy (one player's game) and the opening. */}
      {stats && !study && (
        <AccuracyCard
          label={t('report.accuracy')}
          accuracy={stats.accuracy}
          note={
            stats.analysed_moves < stats.total_user_moves
              ? t('report.analysed', { analysed: stats.analysed_moves, total: stats.total_user_moves })
              : undefined
          }
        />
      )}
      {stats?.opening && <OpeningCard opening={stats.opening} study={study || undefined} />}

      {graph && (
        <ReportSection title={t('report.sections.graph')} open>
          {graph}
        </ReportSection>
      )}

      {stats && study && studyMoments && (
        <>
          <ReportSection title={t('report.sections.comparison')} open>
            <StudyComparison stats={stats} study={study} />
          </ReportSection>
          {studyMoments.length > 0 && (
            <ReportSection title={t('report.sections.keyMoments')} count={studyMoments.length}>
              <KeyMoments moments={studyMoments} onSelectMoment={onSelectMoment} />
            </ReportSection>
          )}
        </>
      )}

      {stats && !study && (
        <>
          <ReportSection title={t('report.sections.classifications')}>
            <ClassificationCounts counts={stats.classification_counts} />
          </ReportSection>

          {Object.keys(stats.phases).length > 0 && (
            <ReportSection title={t('report.sections.phases')}>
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
            </ReportSection>
          )}

          {stats.key_moments.length > 0 && (
            <ReportSection title={t('report.sections.keyMoments')} count={stats.key_moments.length}>
              <KeyMoments moments={stats.key_moments} onSelectMoment={onSelectMoment} />
            </ReportSection>
          )}
        </>
      )}

      {stats && coach && (
        <ReportSection title={t('report.sections.coach')} open>
          {coach}
        </ReportSection>
      )}
    </div>
  )
}
