import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { UserProfile } from '../api/account'
import { Trans, useTranslation } from 'react-i18next'
import Avatar from './Avatar'
import { ArrowRight, Book, Plus, Upload } from './icons'
import LanguageSwitcher from './LanguageSwitcher'

interface LandingPageProps {
  user: UserProfile | null
  photoUrl: string | null
  onNewGame: () => void
  onCoachedGame: () => void
  onLoadPGN: () => void
  onLearnRepertoire: () => void
  onLogin: () => void
  onProfile: () => void
}

export default function LandingPage({ user, photoUrl, onNewGame, onCoachedGame, onLoadPGN, onLearnRepertoire, onLogin, onProfile }: LandingPageProps) {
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
          <div className="hero-actions">
            <button className="primary-action" onClick={onNewGame}>
              <Plus /> {t('landing.newGame')} <ArrowRight />
            </button>
            <button className="secondary-action" onClick={onCoachedGame}>
              <Book /> {t('landing.coachedGame')}
            </button>
            <button className="secondary-action" onClick={onLoadPGN}>
              <Upload /> {t('landing.loadPgn')}
            </button>
            <button className="secondary-action" onClick={onLearnRepertoire}>
              <Book /> {t('landing.learnRepertoire')}
            </button>
          </div>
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
