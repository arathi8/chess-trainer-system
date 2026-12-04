import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { ReactNode } from 'react'
import type { UserProfile } from '../api/account'
import { Trans, useTranslation } from 'react-i18next'
import Avatar from './Avatar'
import LanguageSwitcher from './LanguageSwitcher'
import PlanButton from './PlanButton'

interface LandingPageProps {
  user: UserProfile | null
  photoUrl: string | null
  // The learning path's card (where the user is and the next step, or the invitation to sign in).
  path: ReactNode
  // The tools, for direct use.
  tools: ReactNode
  onOpenPlan: () => void
  onLogin: () => void
  onProfile: () => void
}

// The home screen: the training plan first, and the tools beside it for whoever just wants to play or study.
export default function LandingPage({ user, photoUrl, path, tools, onOpenPlan, onLogin, onProfile }: LandingPageProps) {
  const { t } = useTranslation()
  return (
    <main className="landing">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="landing-header">
        <div className="brand">
          <span className="brand-mark">♞</span>
          <span>chess<span className="gold">trainer</span></span>
        </div>
        <div className="header-actions">
          <LanguageSwitcher />
          <span className="beta">BETA</span>
          {user && <PlanButton onOpen={onOpenPlan} />}
          {user ? (
            <button className="user-chip" onClick={onProfile}>
              <Avatar username={user.username} photoUrl={photoUrl} />
              {user.username}
            </button>
          ) : (
            <button className="outline-btn" onClick={onLogin}>
              {t('landing.login')}
            </button>
          )}
        </div>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <h1><Trans i18nKey="landing.title" components={{ br: <br />, em: <em /> }} /></h1>
          <p>{t('landing.subtitle')}</p>
          <div className="home-path">{path}</div>
          {tools}
        </div>
        <div className="hero-board">
          <div className="board-glow" />
          <div style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '1',
            boxShadow: '0 15px 60px rgba(0,0,0,0.6)',
            border: '10px solid #29271f',
            overflow: 'hidden'
          }}>
            <Chessboard
              options={{
                position: new Chess().fen(),
                boardOrientation: 'white'
              }}
            />
          </div>
          <div className="board-caption">
            <span><span className="live-dot" /> {t('landing.liveAnalysis')} </span>
            <span>{t('landing.withEngines')}</span>
          </div>
        </div>
      </section>
    </main>
  )
}
