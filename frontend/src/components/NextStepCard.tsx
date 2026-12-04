import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchLearningPath } from '../api/learningPath'
import type { LearningPath } from '../api/learningPath'
import { categoryLabel, nextStepLabel, stageProgressLabel } from '../i18n/labels'
import { ArrowRight } from './icons'
import { nextAction } from '../learningPath'
import type { PathAction } from '../learningPath'

interface NextStepCardProps {
  signedIn: boolean
  // Changes when the activity that led here was recorded: the path is fetched again.
  refreshKey?: number
  // On the home screen it is titled "your path"; under a report, "next step".
  home?: boolean
  onAction: (action: PathAction) => void
  onOpenPlan: () => void
  onLogin: () => void
}

// The learning path's "next step", at the end of every tool's report: where the user is in their cycle and
// one button to go on. Without a login it invites the user to sign in to get a plan.
export default function NextStepCard({ signedIn, refreshKey = 0, home = false, onAction, onOpenPlan, onLogin }: NextStepCardProps) {
  const { t } = useTranslation()
  const [path, setPath] = useState<LearningPath | null>(null)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    fetchLearningPath()
      .then(next => {
        if (!cancelled) setPath(next)
      })
      .catch(err => console.error('Could not load the learning path:', err))
    return () => {
      cancelled = true
    }
  }, [signedIn, refreshKey])

  if (!signedIn) {
    return (
      <div className={home ? 'next-step home' : 'next-step'}>
        <span className="eyebrow small">{t(home ? 'path.homeEyebrow' : 'path.nextStep')}</span>
        <p>{t('path.signInForPlan')}</p>
        <button className="outline-btn full" onClick={onLogin}>{t('landing.login')}</button>
      </div>
    )
  }
  if (!path) return null

  return (
    <div className={home ? 'next-step home' : 'next-step'}>
      <span className="eyebrow small">{t(home ? 'path.homeEyebrow' : 'path.nextStep')}</span>
      {path.rating !== null && path.category && (
        <b className="next-step-rating">
          {t('path.ratingLine', { rating: path.rating, category: categoryLabel(t, path.category) })}
        </b>
      )}
      <p>{stageProgressLabel(t, path)}</p>
      <button className="primary-action full" onClick={() => onAction(nextAction(path))}>
        {nextStepLabel(t, path)} <ArrowRight />
      </button>
      <button className="link-btn" onClick={onOpenPlan}>{t('path.openPlan')}</button>
    </div>
  )
}
