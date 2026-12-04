import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { deleteAnalysis, fetchAnalyses } from '../api/analyses'
import type { AnalysisSummary } from '../api/analyses'
import { errorText } from '../api/client'
import { currentLanguage } from '../i18n'

interface SavedAnalysesProps {
  // Opens the game with what was worked out on it.
  onOpen: (analysis: AnalysisSummary) => void
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(currentLanguage() === 'pt' ? 'pt-BR' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  })

// The imported and famous games the user analysed (their own games are in the history), to open them again with
// everything already worked out. Each says what is saved, so a partial analysis is not taken for a complete one.
export default function SavedAnalyses({ onOpen }: SavedAnalysesProps) {
  const { t } = useTranslation()
  const [analyses, setAnalyses] = useState<AnalysisSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchAnalyses(['imported', 'famous'])
      .then(list => {
        if (!cancelled) setAnalyses(list)
      })
      .catch(err => {
        if (!cancelled) setError(errorText(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const remove = async (analysis: AnalysisSummary) => {
    if (!window.confirm(t('savedAnalyses.confirmDelete'))) return
    setError(null)
    try {
      await deleteAnalysis(analysis.id)
      setAnalyses(prev => (prev ?? []).filter(a => a.id !== analysis.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  // What is saved on the game: its analysed moves, then whether the stats and the coach's report are in.
  const contents = (analysis: AnalysisSummary) =>
    [
      t('savedAnalyses.moves', { count: analysis.analysed_moves }),
      t(analysis.has_stats ? 'savedAnalyses.withStats' : 'savedAnalyses.withoutStats'),
      t(analysis.has_report ? 'savedAnalyses.withReport' : 'savedAnalyses.withoutReport')
    ].join(' · ')

  return (
    <>
      {error && <div className="form-error" role="alert">{error}</div>}
      {analyses === null ? (
        !error && <p className="message system">{t('common.loading')}</p>
      ) : analyses.length === 0 ? (
        <p className="message system">{t('savedAnalyses.empty')}</p>
      ) : (
        <ul className="profile-list">
          {analyses.map(analysis => (
            <li key={analysis.id}>
              <span className="grow">
                {analysis.name ?? `${analysis.white ?? '?'} vs ${analysis.black ?? '?'}`}
                <small>
                  {t(analysis.source === 'famous' ? 'savedAnalyses.famous' : 'savedAnalyses.imported')}
                  {' · '}
                  {analysis.study ? t('savedAnalyses.studied') : t(`common.${analysis.user_color}`)}
                  {analysis.result ? ` · ${analysis.result}` : ''}
                  {` · ${formatDate(analysis.updated_at)}`}
                </small>
                <small>{contents(analysis)}</small>
              </span>
              <button className="outline-btn" onClick={() => onOpen(analysis)}>{t('savedAnalyses.open')}</button>
              <button className="outline-btn" onClick={() => void remove(analysis)}>{t('savedAnalyses.delete')}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
