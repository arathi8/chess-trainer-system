import { useEffect, useState } from 'react'
import { Chess } from 'chess.js'
import LandingPage from './components/LandingPage'
import LoadPGNPage from './components/LoadPGNPage'
import SavedAnalyses from './components/SavedAnalyses'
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
import PlanButton from './components/PlanButton'
import ToolsMenu from './components/ToolsMenu'
import { loadLLMConfig, saveLLMConfig } from './llmConfig'
import type { LLMConfig } from './llmConfig'
import { fetchGame, fetchPhoto, logout, restoreSession, saveGame } from './api/account'
import { fetchLearningPath } from './api/learningPath'
import type { ReviewRef } from './api/learningPath'
import { historyPgn, importedPlayers, recognisedSide } from './gameHistory'
import type { FinishedGame } from './gameHistory'
import type { SavedGame, UserProfile } from './api/account'
import type { AnalysisSummary, AnalysisTarget } from './api/analyses'
import { errorText } from './api/client'
import type { PathAction } from './learningPath'
import { fromPathCommentMode, saveCommentMode } from './commentMode'
import type { Color } from './api/types'
import { winnerSide } from './chess/outcome'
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
  // A loaded PGN whose side the user is asked for (its headers did not tell it).
  const [pendingImport, setPendingImport] = useState<Chess | null>(null)
  const [gameMode, setGameMode] = useState<GameMode>('training')
  // The game against Stockfish the colour selection leads to (without a PGN to analyse).
  const [pendingMode, setPendingMode] = useState<GameMode>('training')
  // Whether the training game the colour selection leads to is an assessment, and whether the game on the board
  // is one; the imported game analysed for the learning path (own or famous), if it is one.
  const [pendingAssessment, setPendingAssessment] = useState(false)
  const [assessing, setAssessing] = useState(false)
  const [review, setReview] = useState<ReviewRef | undefined>(undefined)
  // Where the analysis of the game on the board is saved (signed in): an imported, own or famous game.
  const [archive, setArchive] = useState<AnalysisTarget | undefined>(undefined)
  // Whether the imported game on the board is studied as another players' game rather than the user's own.
  const [studying, setStudying] = useState(false)
  // Bumped by each game opened, so a game opened from another game's report starts afresh.
  const [gameKey, setGameKey] = useState(0)
  const [inviteOpen, setInviteOpen] = useState(false)
  // Whether the screen on show was opened from a step of the training plan: going back returns to the plan.
  const [fromPath, setFromPath] = useState(false)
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
  // the logged-in user; the learning path counts them once saved. Returns the game's id in the history, which its
  // saved analysis refers to (null when nothing was saved).
  const saveFinishedGame = async (game: FinishedGame): Promise<number | null> => {
    if (!user) return null
    try {
      return (await saveGame(historyPgn(game, user.username))).id
    } catch (err) {
      console.error('Could not save the game:', err)
      return null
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
    setPendingImport(null)
  }

  const startFreeGame = () => chooseColorFor('training')

  const startCoachedGame = () => chooseColorFor('coached')

  const startAssessment = () => {
    dismissInvite()
    chooseColorFor('training', true)
  }

  // Opens the board on a game: a new one against Stockfish, or an imported one to analyse.
  const openGame = (
    next: Chess,
    color: Color,
    mode: GameMode,
    options: { assessment?: boolean; review?: ReviewRef; study?: boolean; archive?: AnalysisTarget } = {}
  ) => {
    setGame(next)
    setUserColor(color)
    setGameMode(mode)
    setAssessing(Boolean(options.assessment))
    setReview(options.review)
    setStudying(Boolean(options.study))
    setArchive(options.archive)
    setGameKey(key => key + 1)
    setScreen('game')
  }

  const parsePgn = (pgn: string): Chess | null => {
    const loaded = new Chess()
    try {
      loaded.loadPgn(pgn)
      return loaded
    } catch (err) {
      console.error('Invalid PGN:', err)
      alert(i18n.t('pgnLoader.invalid'))
      return null
    }
  }

  // A game to analyse, opened on its starting position: the user's own, from the side they played, or one they
  // study ('study': another players' game, from the winner's side, the coach speaking of its players). `ref`: a
  // game the learning path counts once analysed.
  // Signed in, the analysis is saved: an own or famous game by its id, an imported one by its PGN.
  const analyseGame = (loaded: Chess, side: Color | 'study', ref?: ReviewRef) => {
    const study = side === 'study'
    const color = study ? winnerSide(loaded.getHeaders().Result) : side
    const archive: AnalysisTarget | undefined = !user
      ? undefined
      : ref
        ? { source: ref.source, ref: ref.ref, user_color: color, study }
        : { source: 'imported', pgn: loaded.pgn(), user_color: color, study }
    openGame(loaded, color, 'review', { review: ref, study, archive })
  }

  // An analysis saved before (an imported or famous game, or one of the history's), opened as it was left: from
  // the same point of view, so it is the same record. A famous game counts again for the learning path.
  const revisitAnalysis = (saved: AnalysisSummary) => {
    const loaded = parsePgn(saved.pgn)
    if (!loaded) return
    const review: ReviewRef | undefined =
      saved.source === 'imported' ? undefined : { source: saved.source, ref: saved.ref }
    const archive: AnalysisTarget = saved.source === 'imported'
      ? { source: 'imported', pgn: saved.pgn, user_color: saved.user_color, study: saved.study }
      : { source: saved.source, ref: saved.ref, user_color: saved.user_color, study: saved.study }
    openGame(loaded, saved.user_color, 'review', { review, study: saved.study, archive })
  }

  // A game of the user's history: its headers tell the side they played.
  const reviewOwnGame = (saved: SavedGame) => {
    const loaded = parsePgn(saved.pgn)
    if (!loaded) return
    analyseGame(loaded, recognisedSide(loaded.getHeaders(), user?.username) ?? 'white', { source: 'own', ref: String(saved.id) })
  }

  // What the learning path's buttons open; the screen then leads back to the plan.
  const runPathAction = (action: PathAction) => {
    setFromPath(true)
    switch (action.kind) {
      case 'assessment':
        return startAssessment()
      case 'repertoire':
        if (action.opening && action.color) return trainOpening({ opening: action.opening, color: action.color })
        return openRepertoire()
      case 'coached':
        return startCoachedGame()
      case 'play':
        return startFreeGame()
      case 'review_own':
        fetchGame(action.gameId)
          .then(reviewOwnGame)
          .catch(err => alert(errorText(err)))
        return
      case 'review_famous': {
        // A reference game of the platform: studied, never the user's own.
        const loaded = parsePgn(action.game.pgn)
        if (loaded) analyseGame(loaded, 'study', { source: 'famous', ref: action.game.id })
        return
      }
    }
  }

  const openTrainingPlan = () => {
    if (!user) return setAuthModalOpen(true)
    setFromPath(false)
    setScreen('training-plan')
  }

  // The tools used directly, outside the plan (it still counts what they do).
  const direct = (open: () => void) => () => {
    setFromPath(false)
    open()
  }

  // The header's way to the plan, on the tools' screens.
  const planButton = user ? <PlanButton onOpen={openTrainingPlan} fromPath={fromPath} /> : null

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

  const openPgnLoader = () => {
    setScreen('pgn-loader')
  }

  // A loaded PGN goes straight to analysis when its headers tell the user's side (their name, or a game of this
  // platform); otherwise the user says which side they played, or that they did not play it.
  const handlePGNLoaded = (pgn: string) => {
    const loaded = parsePgn(pgn)
    if (!loaded) return
    const side = recognisedSide(loaded.getHeaders(), user?.username)
    if (side) return analyseGame(loaded, side)
    setPendingImport(loaded)
    setScreen('color-selection')
  }

  const studyPendingImport = () => {
    if (!pendingImport) return
    analyseGame(pendingImport, 'study')
    setPendingImport(null)
  }

  const handleColorSelected = (color: Color) => {
    if (pendingImport) {
      analyseGame(pendingImport, color)
      setPendingImport(null)
    } else {
      openGame(new Chess(), color, pendingMode, { assessment: pendingAssessment })
    }
  }

  const goHome = () => {
    setFromPath(false)
    setScreen('home')
  }

  // Back from a tool: to the plan if it was opened from there, else home.
  const goBack = () => {
    if (fromPath && user) {
      setFromPath(false)
      return setScreen('training-plan')
    }
    goHome()
  }

  const handleCancelColorSelection = () => {
    setPendingImport(null)
    goBack()
  }

  const openRepertoire = () => {
    setScreen('repertoire-picker')
  }

  const trainOpening = (selection: RepertoireSelection) => {
    setRepertoire(selection)
    setScreen('repertoire')
  }

  return (
    <LanguageContext.Provider value={languageState}>
      {screen === 'home' && (
        <LandingPage 
          user={user}
          photoUrl={photoUrl}
          path={
            <NextStepCard
              signedIn={user !== null}
              home
              onAction={runPathAction}
              onOpenPlan={openTrainingPlan}
              onLogin={() => setAuthModalOpen(true)}
            />
          }
          tools={
            <ToolsMenu
              onFreeGame={direct(startFreeGame)}
              onCoachedGame={direct(startCoachedGame)}
              onRepertoire={direct(openRepertoire)}
              onAnalyseGame={direct(openPgnLoader)}
            />
          }
          onOpenPlan={openTrainingPlan}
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
          onRevisitAnalysis={revisitAnalysis}
          onTrainRepertoire={trainOpening}
          onOpenPlan={openTrainingPlan}
          onLogout={handleLogout}
          onBack={goHome}
        />
      )}

      {screen === 'training-plan' && user && (
        <TrainingPlan
          // A new login loads its own plan.
          key={user.id}
          onAction={runPathAction}
          onBack={goHome}
        />
      )}

      {screen === 'repertoire-picker' && (
        <RepertoirePicker
          onStart={trainOpening}
          onBack={goBack}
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
          planButton={planButton}
          onChangeOpening={openRepertoire}
          onBackHome={goBack}
        />
      )}
      
      {screen === 'pgn-loader' && (
        <LoadPGNPage
          onPGNLoaded={handlePGNLoaded}
          savedAnalyses={user && <SavedAnalyses onOpen={revisitAnalysis} />}
          onBack={goBack}
        />
      )}
      
      {screen === 'color-selection' && (
        <ColorSelector 
          importing={pendingImport !== null}
          players={pendingImport ? importedPlayers(pendingImport) : undefined}
          onSelectColor={handleColorSelected}
          onStudy={studyPendingImport}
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
          study={studying}
          llmConfig={llmConfig}
          coach={coach}
          onLLMConfigChange={handleLLMConfigChange}
          onGameFinished={(pgn, result) =>
            saveFinishedGame({ pgn, result, userColor, kind: assessing ? 'assessment' : gameMode === 'coached' ? 'coached' : 'training' })
          }
          archive={archive}
          saveAnalysis={user !== null}
          nextStep={nextStep}
          // Another game of the same kind.
          planButton={planButton}
          onNewGame={assessing ? startAssessment : gameMode === 'coached' ? startCoachedGame : startFreeGame}
          onBackHome={goBack}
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