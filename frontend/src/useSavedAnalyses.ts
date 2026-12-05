import { useEffect, useState } from 'react'
import { deleteAnalysis, fetchAnalyses } from './api/analyses'
import type { AnalysisSource, AnalysisSummary } from './api/analyses'
import { errorText } from './api/client'

// The saved analyses of some sources (the imported and famous games: the user's own are in the history), loaded
// once, with their removal.
export function useSavedAnalyses(sources: AnalysisSource[]) {
  const [analyses, setAnalyses] = useState<AnalysisSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = sources.join(',')

  useEffect(() => {
    let cancelled = false
    fetchAnalyses(key.split(',') as AnalysisSource[])
      .then(list => {
        if (!cancelled) setAnalyses(list)
      })
      .catch(err => {
        if (!cancelled) setError(errorText(err))
      })
    return () => {
      cancelled = true
    }
  }, [key])

  const remove = async (analysis: AnalysisSummary) => {
    setError(null)
    try {
      await deleteAnalysis(analysis.id)
      setAnalyses(prev => (prev ?? []).filter(a => a.id !== analysis.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  return { analyses, error, remove }
}
