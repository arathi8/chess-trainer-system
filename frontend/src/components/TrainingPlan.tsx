import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '../api/client'
import { fetchAssessments, fetchLearningPath, fetchRating, savePathSettings, skipStage } from '../api/learningPath'
import type { Assessment, FocusOpening, LearningPath, PathCommentMode, PathStage, Rating, SkippableStage } from '../api/learningPath'
import { fetchRepertoireCatalog } from '../api/repertoire'
import type { Color } from '../api/types'
import { percent } from '../chess/utils'
import { fromPathCommentMode, saveCommentMode } from '../commentMode'
import { categoryLabel, colorLabel, nextStepLabel, stageLabel, stageProgressLabel, themeLabel } from '../i18n/labels'
import { nextAction } from '../learningPath'
import type { PathAction } from '../learningPath'
import { ArrowLeft, ArrowRight } from './icons'
import LanguageSwitcher from './LanguageSwitcher'
import ReportedRatingForm from './ReportedRatingForm'

interface TrainingPlanProps {
  onAction: (action: PathAction) => void
  onBack: () => void
}

const SKIPPABLE: PathStage[] = ['repertoire', 'coached', 'analysis']

const date = (iso: string) => new Date(iso).toLocaleDateString()

// The training plan: the user's rating and category, the stages of their current cycle with the next action,
// the recommendations (openings, an own game, a famous game), the rating's history and how to customise the path.
export default function TrainingPlan({ onAction, onBack }: TrainingPlanProps) {
  const { t } = useTranslation()
  const [path, setPath] = useState<LearningPath | null>(null)
  const [rating, setRating] = useState<Rating | null>(null)
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [error, setError] = useState<string | null>(null)
  // Every opening of the catalog (families and variations), for the focus openings' field.
  const [openingNames, setOpeningNames] = useState<string[]>([])
  const [focusName, setFocusName] = useState('')
  const [focusColor, setFocusColor] = useState<Color>('white')
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchLearningPath(), fetchRating(), fetchAssessments()])
      .then(([nextPath, nextRating, history]) => {
        if (cancelled) return
        setPath(nextPath)
        setRating(nextRating)
        setAssessments(history)
      })
      .catch(err => !cancelled && setError(errorText(err)))
    fetchRepertoireCatalog()
      .then(catalog => !cancelled && setOpeningNames(catalog.flatMap(f => [f.name, ...f.variations.map(v => v.name)])))
      .catch(err => console.error('Repertoire catalog error:', err))
    return () => {
      cancelled = true
    }
  }, [])

  const refreshAfter = async (request: Promise<LearningPath>) => {
    setSettingsMessage(null)
    try {
      setPath(await request)
      setRating(await fetchRating())
    } catch (err) {
      setSettingsMessage(errorText(err))
    }
  }

  const saveSettings = (focus: FocusOpening[], commentMode: PathCommentMode | null) => {
    // The coached game reads the comment mode from this browser.
    if (commentMode) saveCommentMode(fromPathCommentMode(commentMode))
    void refreshAfter(savePathSettings({ focus_openings: focus, comment_mode: commentMode }))
  }

  const header = (
    <header className="topbar">
      <button className="brand compact" onClick={onBack}>
        <span className="brand-mark">♞</span>
        <span>chess<span className="gold">trainer</span></span>
      </button>
      <div className="top-actions">
        <LanguageSwitcher />
        <button className="outline-btn" onClick={onBack}>
          <ArrowLeft /> {t('profile.home')}
        </button>
      </div>
    </header>
  )

  if (!path) {
    return (
      <main className="loader-page">
        {header}
        <div className="profile-page">
          <section className="profile-section">
            {error ? <div className="form-error" role="alert">{error}</div> : <p className="message system">{t('common.loading')}</p>}
          </section>
        </div>
      </main>
    )
  }

  const { recommendations, settings } = path
  const focus = settings.focus_openings

  return (
    <main className="loader-page">
      {header}
      <div className="profile-page">
        <section className="profile-section">
          <span className="eyebrow small">{t('path.plan.levelEyebrow')}</span>
          <h1>{path.rating ?? '—'}</h1>
          <p className="profile-meta">
            {path.category
              ? t('path.plan.level', { category: categoryLabel(t, path.category), count: path.assessments })
              : t('path.plan.noLevel')}
          </p>
          <details className="invite-reported">
            <summary>{t('path.invite.haveRating')}</summary>
            <p className="message system">{t('path.reported.hint')}</p>
            <ReportedRatingForm
              current={rating}
              onSaved={saved => {
                setRating(saved)
                void refreshAfter(fetchLearningPath())
              }}
            />
          </details>
        </section>

        <section className="profile-section">
          <span className="eyebrow small">{t('path.plan.cycleEyebrow', { cycle: path.cycle })}</span>
          <h2>{t('path.plan.title')}</h2>
          <p className="message">{stageProgressLabel(t, path)}</p>
          <button className="primary-action" onClick={() => onAction(nextAction(path))}>
            {nextStepLabel(t, path)} <ArrowRight />
          </button>

          <ol className="path-stages">
            {path.stages.map(stage => {
              const current = stage.stage === path.current_stage
              return (
                <li key={stage.stage} className={current ? 'current' : stage.done ? 'done' : undefined}>
                  <span className="grow">
                    <b>{stageLabel(t, stage.stage)}</b>
                    <small>
                      {stage.skipped
                        ? t('path.plan.skipped')
                        : stage.done
                          ? t('path.plan.done')
                          : t('path.plan.stageProgress', { progress: stage.progress, target: stage.target })}
                    </small>
                    <span className="repertoire-bar">
                      <span style={{ width: `${stage.done ? 100 : percent(stage.progress, stage.target)}%` }} />
                    </span>
                  </span>
                  {current && path.assessments > 0 && SKIPPABLE.includes(stage.stage) && (
                    <button className="outline-btn" onClick={() => void refreshAfter(skipStage(stage.stage as SkippableStage))}>
                      {t('path.plan.skip')}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
          {path.assessments > 0 && path.current_stage !== 'reassessment' && (
            <button className="link-btn" onClick={() => onAction({ kind: 'assessment' })}>{t('path.plan.reassessNow')}</button>
          )}
        </section>

        <section className="profile-section">
          <span className="eyebrow small">{t('path.plan.recommendationsEyebrow')}</span>
          <h2>{t('path.plan.recommendationsTitle')}</h2>

          <h3 className="profile-subtitle">{t('path.plan.openings')}</h3>
          {recommendations.openings.length === 0 ? (
            <p className="message system">{t('path.plan.noOpenings')}</p>
          ) : (
            <ul className="profile-list">
              {recommendations.openings.map(item => (
                <li key={`${item.opening.name}|${item.color}`}>
                  <span className="grow">
                    {item.opening.eco} {item.opening.name}
                    <small>
                      {colorLabel(t, item.color)} · {t(`path.reason.${item.reason}`)} ·{' '}
                      {t('path.plan.linesDone', { completed: item.completed, total: item.total })}
                    </small>
                  </span>
                  <button className="outline-btn" onClick={() => onAction({ kind: 'repertoire', opening: item.opening, color: item.color })}>
                    {t('profile.trainRepertoire')}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="profile-subtitle">{t('path.plan.ownGame')}</h3>
          {recommendations.own_game ? (
            <ul className="profile-list">
              <li>
                <span className="grow">
                  {recommendations.own_game.white ?? '?'} × {recommendations.own_game.black ?? '?'}
                  <small>
                    {date(recommendations.own_game.created_at)}
                    {recommendations.own_game.result ? ` · ${recommendations.own_game.result}` : ''}
                  </small>
                </span>
                <button className="outline-btn" onClick={() => recommendations.own_game && onAction({ kind: 'review_own', gameId: recommendations.own_game.id })}>
                  {t('profile.review')}
                </button>
              </li>
            </ul>
          ) : (
            <p className="message system">{t('path.plan.noOwnGame')}</p>
          )}

          <h3 className="profile-subtitle">{t('path.plan.famousGame')}</h3>
          {recommendations.famous_game ? (
            <ul className="profile-list">
              <li>
                <span className="grow">
                  {recommendations.famous_game.name}
                  <small>
                    {recommendations.famous_game.white} × {recommendations.famous_game.black}
                    {recommendations.famous_game.year ? `, ${recommendations.famous_game.year}` : ''} ·{' '}
                    {themeLabel(t, recommendations.famous_game.theme)}
                  </small>
                </span>
                <button className="outline-btn" onClick={() => recommendations.famous_game && onAction({ kind: 'review_famous', game: recommendations.famous_game })}>
                  {t('path.plan.study')}
                </button>
              </li>
            </ul>
          ) : (
            <p className="message system">{t('path.plan.noFamousGame')}</p>
          )}
        </section>

        <section className="profile-section">
          <span className="eyebrow small">{t('path.plan.historyEyebrow')}</span>
          <h2>{t('path.plan.historyTitle')}</h2>
          {assessments.length === 0 ? (
            <p className="message system">{t('path.plan.noHistory')}</p>
          ) : (
            <ul className="profile-list">
              {[...assessments].reverse().map(item => (
                <li key={item.id}>
                  <span className="grow">
                    {t('path.plan.historyRating', { rating: item.rating_after })}
                    <small>
                      {date(item.created_at)} · {t('path.plan.historyDetails', { performance: item.performance, accuracy: item.accuracy })}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-section">
          <span className="eyebrow small">{t('path.plan.settingsEyebrow')}</span>
          <h2>{t('path.plan.settingsTitle')}</h2>
          {settingsMessage && <div className="form-error" role="alert">{settingsMessage}</div>}

          <h3 className="profile-subtitle">{t('path.plan.focusOpenings')}</h3>
          <p className="message system">{t('path.plan.focusHint')}</p>
          {focus.length > 0 && (
            <ul className="profile-list">
              {focus.map(item => (
                <li key={`${item.name}|${item.color}`}>
                  <span className="grow">
                    {item.name}
                    <small>{colorLabel(t, item.color)}</small>
                  </span>
                  <button
                    className="outline-btn"
                    onClick={() => saveSettings(focus.filter(f => f !== item), settings.comment_mode)}
                  >
                    {t('path.plan.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="settings-form focus-form"
            onSubmit={event => {
              event.preventDefault()
              if (!focusName.trim()) return
              saveSettings([...focus, { name: focusName.trim(), color: focusColor }], settings.comment_mode)
              setFocusName('')
            }}
          >
            <input list="focus-openings" value={focusName} onChange={e => setFocusName(e.target.value)} placeholder={t('path.plan.focusPlaceholder')} />
            <datalist id="focus-openings">
              {openingNames.map(name => <option key={name} value={name} />)}
            </datalist>
            <select value={focusColor} onChange={e => setFocusColor(e.target.value as Color)}>
              <option value="white">{colorLabel(t, 'white')}</option>
              <option value="black">{colorLabel(t, 'black')}</option>
            </select>
            <button className="outline-btn" type="submit" disabled={focus.length >= 6}>{t('path.plan.add')}</button>
          </form>

          <h3 className="profile-subtitle">{t('game.commentModeLabel')}</h3>
          <div className="comment-mode" role="group" aria-label={t('game.commentModeLabel')}>
            {(['every', 'on_demand'] as const).map(option => (
              <button
                key={option}
                className={option === (settings.comment_mode ?? 'every') ? 'active' : undefined}
                onClick={() => saveSettings(focus, option)}
              >
                {t(option === 'every' ? 'game.commentEveryMove' : 'game.commentOnDemand')}
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
