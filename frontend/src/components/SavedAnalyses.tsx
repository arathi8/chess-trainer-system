import { useTranslation } from 'react-i18next'
import type { AnalysisSummary } from '../api/analyses'
import { currentLanguage } from '../i18n'
import { useSavedAnalyses } from '../useSavedAnalyses'

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(currentLanguage() === 'pt' ? 'pt-BR' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  })

interface SavedAnalysisListProps {
  analyses: AnalysisSummary[]
  // Opens the game with what was worked out on it.
  onOpen: (analysis: AnalysisSummary) => void
  onDelete: (analysis: AnalysisSummary) => void
  // Shown when there is none.
  empty: string
  // Whether each one says where it comes from (a famous game, an imported PGN): not when they are all from one.
  showSource?: boolean
}

// Analysed games, each with what is saved on it, so a partial analysis is not taken for a complete one.
export function SavedAnalysisList({ analyses, onOpen, onDelete, empty, showSource = true }: SavedAnalysisListProps) {
  const { t } = useTranslation()
  if (analyses.length === 0) return <p className="message system">{empty}</p>

  const remove = (analysis: AnalysisSummary) => {
    if (window.confirm(t('savedAnalyses.confirmDelete'))) onDelete(analysis)
  }
  // What is saved on the game: its analysed moves, then whether the stats and the coach's report are in.
  const contents = (analysis: AnalysisSummary) =>
    [
      t('savedAnalyses.moves', { count: analysis.analysed_moves }),
      t(analysis.has_stats ? 'savedAnalyses.withStats' : 'savedAnalyses.withoutStats'),
      t(analysis.has_report ? 'savedAnalyses.withReport' : 'savedAnalyses.withoutReport')
    ].join(' · ')

  return (
    <ul className="profile-list">
      {analyses.map(analysis => (
        <li key={analysis.id}>
          <span className="grow">
            {analysis.name ?? `${analysis.white ?? '?'} vs ${analysis.black ?? '?'}`}
            <small>
              {showSource && `${t(analysis.source === 'famous' ? 'savedAnalyses.famous' : 'savedAnalyses.imported')} · `}
              {analysis.study ? t('savedAnalyses.studied') : t(`common.${analysis.user_color}`)}
              {analysis.result ? ` · ${analysis.result}` : ''}
              {` · ${formatDate(analysis.updated_at)}`}
            </small>
            <small>{contents(analysis)}</small>
          </span>
          <button className="outline-btn" onClick={() => onOpen(analysis)}>{t('savedAnalyses.open')}</button>
          <button className="outline-btn" onClick={() => remove(analysis)}>{t('savedAnalyses.delete')}</button>
        </li>
      ))}
    </ul>
  )
}

// The imported and famous games the user analysed, together (under "Load PGN"), to open them again with
// everything already worked out.
export default function SavedAnalyses({ onOpen }: { onOpen: (analysis: AnalysisSummary) => void }) {
  const { t } = useTranslation()
  const { analyses, error, remove } = useSavedAnalyses(['imported', 'famous'])
  return (
    <>
      {error && <div className="form-error" role="alert">{error}</div>}
      {analyses === null ? (
        !error && <p className="message system">{t('common.loading')}</p>
      ) : (
        <SavedAnalysisList
          analyses={analyses}
          onOpen={onOpen}
          onDelete={analysis => void remove(analysis)}
          empty={t('savedAnalyses.empty')}
        />
      )}
    </>
  )
}
