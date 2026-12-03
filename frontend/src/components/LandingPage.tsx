import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { UserProfile } from '../api/account'
import { Trans, useTranslation } from 'react-i18next'
import Avatar from './Avatar'

const Plus = ({ size = 19 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
const ArrowRight = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
const Upload = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>

const Book = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>

interface LandingPageProps {
  user: UserProfile | null
  photoUrl: string | null
  onNewGame: () => void
  onLoadPGN: () => void
  onLearnRepertoire: () => void
  onLogin: () => void
  onProfile: () => void
}

export default function LandingPage({ user, photoUrl, onNewGame, onLoadPGN, onLearnRepertoire, onLogin, onProfile }: LandingPageProps) {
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
