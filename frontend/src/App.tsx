import { useEffect, useState } from 'react'
import { Chess } from 'chess.js'
import LandingPage from './components/LandingPage'
import LoadPGNPage from './components/LoadPGNPage'
import ColorSelector from './components/ColorSelector'
import GameBoard from './components/GameBoard'
import AuthModal from './components/AuthModal'
import ProfilePage from './components/ProfilePage'
import FriendsBar from './components/FriendsBar'
import type { GameMode } from './components/GameBoard'
import RepertoirePicker from './components/RepertoirePicker'
import type { RepertoireSelection } from './components/RepertoirePicker'
import RepertoireTrainer from './components/RepertoireTrainer'
import TrainingPlan from './components/TrainingPlan'
import NextStepCard from './components/NextStepCard'
import AssessmentInvite from './components/AssessmentInvite'
import { loadLLMConfig, saveLLMConfig } from './llmConfig'
import type { LLMConfig } from './llmConfig'
import { fetchGame, fetchPhoto, logout, restoreSession, saveGame } from './api/account'
import { fetchLearningPath } from './api/learningPath'
import type { ReviewRef } from './api/learningPath'
import { historyPgn } from './gameHistory'
import type { FinishedGame } from './gameHistory'
import type { SavedGame, UserProfile } from './api/account'
import { errorText } from './api/client'
import { famousGameSide } from './learningPath'
import type { PathAction } from './learningPath'
import { fromPathCommentMode, saveCommentMode } from './commentMode'
import type { Color } from './api/types'
import { useFriends, usePresence } from './useFriends'
import { useCoachSettings } from './useCoachSettings'
import i18n from './i18n'
import { LanguageContext, useLanguage } from './i18n/useLanguage'

type Screen = 'home' | 'pgn-loader' | 'color-selection' | 'game' | 'profile' | 'repertoire-picker' | 'repertoire' | 'training-plan'

// The assessment invite, once put off, waits for the next session.
const INVITE_DISMISSED_KEY = 'chesstrainer.assessment-invite-dismissed'

const inviteDismissed = () => {
  try {
    return sessionStorage.getItem(INVITE_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [userColor, setUserColor] = useState<Color>('white')
  const [game, setGame] = useState<Chess>(new Chess())
  const [pendingPgn, setPendingPgn] = useState<string | null>(null)
  const [gameMode, setGameMode] = useState<GameMode>('training')
  // The game against Stockfish the colour selection leads to (without a PGN to analyse).
  const [pendingMode, setPendingMode] = useState<GameMode>('training')
  // Whether the training game the colour selection leads to is an assessment, and whether the game on the board
  // is one; the imported game analysed for the learning path (own or famous), if it is one.
  const [pendingAssessment, setPendingAssessment] = useState(false)
  const [assessing, setAssessing] = useState(false)
  const [review, setReview] = useState<ReviewRef | undefined>(undefined)
  // Bumped by each game opened, so a game opened from another game's report starts afresh.
  const [gameKey, setGameKey] = useState(0)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [llmConfig, setLlmConfig] = useState<LLMConfig | null>(loadLLMConfig)
  const [repertoire, setRepertoire] = useState<RepertoireSelection | null>(null)
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)

  // Friends, their online status and pending requests, shared by the friends bar and the profile page.
  const friendsState = useFriends(user?.id ?? null)
  usePresence(user?.id ?? null)

  // The interface language, saved in the profile when logged in.
  const languageState = useLanguage(user, setUser)

  // The LLM settings saved in the profile, and whether the coach has settings to use.
  const { saved: savedLLMSettings, setSaved: setSavedLLMSettings, coach } = useCoachSettings(user, llmConfig)

  // Resume the login kept from a previous visit.
  useEffect(() => {
    restoreSession().then(setUser)
  }, [])

  // Once logged in: invite the user to the assessment while they have none, and take the coached game's
  // comment mode from the training plan's settings.
  const signedInId = user?.id
  useEffect(() => {
    if (!signedInId) return
    let cancelled = false
    fetchLearningPath()
      .then(path => {
        if (cancelled) return
        if (path.settings.comment_mode) saveCommentMode(fromPathCommentMode(path.settings.comment_mode))
        if (path.assessments === 0 && !inviteDismissed()) setInviteOpen(true)
      })
      .catch(err => console.error('Could not load the learning path:', err))
    return () => {
      cancelled = true
    }
  }, [signedInId])

  const dismissInvite = () => {
    setInviteOpen(false)
    try {
      sessionStorage.setItem(INVITE_DISMISSED_KEY, '1')
    } catch {
      // It then shows again on the next login.
    }
  }

  // The photo is served only to its owner, so it is fetched with the login and shown through an object URL.
  const handlePhotoChange = (photo: Blob | null) => {
    setPhotoUrl(previous => {
      if (previous) URL.revokeObjectURL(previous)
      return photo ? URL.createObjectURL(photo) : null
    })
  }

  const userId = user?.id
  const userHasPhoto = user?.has_photo
  useEffect(() => {
    if (!userId || !userHasPhoto) return
    let cancelled = false
    fetchPhoto()
      .then(photo => {
        if (!cancelled && photo) handlePhotoChange(photo)
      })
      .catch(err => console.error('Could not load the photo:', err))
    return () => {
      cancelled = true
    }
  }, [userId, userHasPhoto])

  const handleAuthenticated = (authenticated: UserProfile) => {
    setUser(authenticated)
    setAuthModalOpen(false)
  }

  const handleLogout = async () => {
    await logout()
    setUser(null)
    handlePhotoChange(null)
    setInviteOpen(false)
    setScreen('home')
  }

  // Games against the engine (training, coached and assessment games, repertoire play-outs) go to the history of
  // the logged-in user; the learning path counts them once saved.
  const saveFinishedGame = async (game: FinishedGame) => {
    if (!user) return
    try {
      await saveGame(historyPgn(game, user.username))
    } catch (err) {
      console.error('Could not save the game:', err)
    }
  }

  const handleLLMConfigChange = (config: LLMConfig | null) => {
    setLlmConfig(config)
    saveLLMConfig(config)
  }

  // A game against Stockfish, after the colour selection.
  const chooseColorFor = (mode: GameMode, assessment = false) => {
    setPendingMode(mode)
    setPendingAssessment(assessment)
    setScreen('color-selection')
    setPendingPgn(null)
  }

  const handleNewGame = () => chooseColorFor('training')

  const handleCoachedGame = () => chooseColorFor('coached')

  const startAssessment = () => {
    dismissInvite()
    chooseColorFor('training', true)
  }

  // Opens the board on a game: a new one against Stockfish, or an imported one to analyse.
  const openGame = (next: Chess, color: Color, mode: GameMode, options: { assessment?: boolean; review?: ReviewRef } = {}) => {
    setGame(next)
    setUserColor(color)
    setGameMode(mode)
    setAssessing(Boolean(options.assessment))
    setReview(options.review)
    setGameKey(key => key + 1)
    setScreen('game')
  }

  // A game to analyse that the learning path counts: one of the user's own (the side they played is known
  // from the headers) or a famous one (from the winner's side).
  const reviewPgn = (pgn: string, color: Color, ref: ReviewRef) => {
    const loaded = new Chess()
    try {
      loaded.loadPgn(pgn)
    } catch (err) {
      console.error('Invalid PGN:', err)
      alert(i18n.t('pgnLoader.invalidStartingNew'))
      return
    }
    openGame(loaded, color, 'review', { review: ref })
  }

  const reviewOwnGame = (saved: SavedGame) => {
    const color: Color = user && saved.black === user.username && saved.white !== user.username ? 'black' : 'white'
    reviewPgn(saved.pgn, color, { source: 'own', ref: String(saved.id) })
  }

  // What the learning path's buttons open.
  const runPathAction = (action: PathAction) => {
    switch (action.kind) {
      case 'assessment':
        return startAssessment()
      case 'repertoire':
        if (action.opening && action.color) return handleRepertoireStart({ opening: action.opening, color: action.color })
        return handleLearnRepertoire()
      case 'coached':
        return handleCoachedGame()
      case 'play':
        return handleNewGame()
      case 'review_own':
        fetchGame(action.gameId)
          .then(reviewOwnGame)
          .catch(err => alert(errorText(err)))
        return
      case 'review_famous':
        return reviewPgn(action.game.pgn, famousGameSide(action.game), { source: 'famous', ref: action.game.id })
    }
  }

  const openTrainingPlan = () => (user ? setScreen('training-plan') : setAuthModalOpen(true))

  // The learning path's next step, at the end of each tool's report.
  const nextStep = (refreshKey: number) => (
    <NextStepCard
      signedIn={user !== null}
      refreshKey={refreshKey}
      onAction={runPathAction}
      onOpenPlan={openTrainingPlan}
      onLogin={() => setAuthModalOpen(true)}
    />
  )

  const handleLoadPGN = () => {
    setScreen('pgn-loader')
  }

  const handlePGNLoaded = (pgn: string) => {
    setPendingPgn(pgn)
    setScreen('color-selection')
  }

  const handleColorSelected = (color: Color) => {
    if (pendingPgn) {
      const newGame = new Chess()
      try {
        newGame.loadPgn(pendingPgn)
        openGame(newGame, color, 'review')
      } catch (err) {
        console.error('Invalid PGN:', err)
        alert(i18n.t('pgnLoader.invalidStartingNew'))
        openGame(new Chess(), color, 'training')
      }
      setPendingPgn(null)
    } else {
      openGame(new Chess(), color, pendingMode, { assessment: pendingAssessment })
    }
  }

  const handleCancelColorSelection = () => {
    setScreen('home')
    setPendingPgn(null)
  }

  const handleBackHome = () => {
    setScreen('home')
  }

  const handleLearnRepertoire = () => {
    setScreen('repertoire-picker')
  }

  const handleRepertoireStart = (selection: RepertoireSelection) => {
    setRepertoire(selection)
    setScreen('repertoire')
  }

  return (
    <LanguageContext.Provider value={languageState}>
      {screen === 'home' && (
        <LandingPage 
          user={user}
          photoUrl={photoUrl}
          onNewGame={handleNewGame} 
          onCoachedGame={handleCoachedGame}
          onLoadPGN={handleLoadPGN}
          onLearnRepertoire={handleLearnRepertoire}
          onLogin={() => setAuthModalOpen(true)}
          onProfile={() => setScreen('profile')}
        />
      )}

      {screen === 'profile' && user && (
        <ProfilePage
          user={user}
          photoUrl={photoUrl}
          friendsState={friendsState}
          onUserChange={setUser}
          onPhotoChange={handlePhotoChange}
          llmSettings={savedLLMSettings}
          onLLMSettingsChange={setSavedLLMSettings}
          onReviewGame={reviewOwnGame}
          onTrainRepertoire={handleRepertoireStart}
          onLogout={handleLogout}
          onBack={handleBackHome}
        />
      )}

      {screen === 'training-plan' && user && (
        <TrainingPlan
          // A new login loads its own plan.
          key={user.id}
          onAction={runPathAction}
          onBack={handleBackHome}
        />
      )}

      {screen === 'repertoire-picker' && (
        <RepertoirePicker
          onStart={handleRepertoireStart}
          onBack={handleBackHome}
        />
      )}

      {screen === 'repertoire' && repertoire && (
        <RepertoireTrainer
          // A new selection starts a fresh session.
          key={`${repertoire.opening.name}|${repertoire.color}`}
          selection={repertoire}
          llmConfig={llmConfig}
          coach={coach}
          signedIn={user !== null}
          onLLMConfigChange={handleLLMConfigChange}
          onPlayoutFinished={saveFinishedGame}
          nextStep={nextStep}
          onChangeOpening={handleLearnRepertoire}
          onBackHome={handleBackHome}
        />
      )}
      
      {screen === 'pgn-loader' && (
        <LoadPGNPage 
          onPGNLoaded={handlePGNLoaded}
          onBack={handleBackHome}
        />
      )}
      
      {screen === 'color-selection' && (
        <ColorSelector 
          importing={pendingPgn !== null}
          onSelectColor={handleColorSelected}
          onCancel={handleCancelColorSelection}
        />
      )}
      
      {screen === 'game' && (
        <GameBoard 
          key={gameKey}
          initialGame={game}
          userColor={userColor}
          mode={gameMode}
          purpose={assessing ? 'assessment' : undefined}
          review={review}
          llmConfig={llmConfig}
          coach={coach}
          onLLMConfigChange={handleLLMConfigChange}
          onGameFinished={(pgn, result) =>
            saveFinishedGame({ pgn, result, userColor, kind: assessing ? 'assessment' : gameMode === 'coached' ? 'coached' : 'training' })
          }
          nextStep={nextStep}
          // Another game of the same kind.
          onNewGame={assessing ? startAssessment : gameMode === 'coached' ? handleCoachedGame : handleNewGame}
          onBackHome={handleBackHome}
        />
      )}

      {user && <FriendsBar state={friendsState} />}

      {inviteOpen && !authModalOpen && (
        <AssessmentInvite onStart={startAssessment} onDismiss={dismissInvite} />
      )}

      {authModalOpen && (
        <AuthModal
          onAuthenticated={handleAuthenticated}
          onCancel={() => setAuthModalOpen(false)}
        />
      )}
    </LanguageContext.Provider>
  )
}

export default App