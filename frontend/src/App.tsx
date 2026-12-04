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
import { loadLLMConfig, saveLLMConfig } from './llmConfig'
import type { LLMConfig } from './llmConfig'
import { fetchPhoto, logout, restoreSession, saveGame } from './api/account'
import { historyPgn } from './gameHistory'
import type { FinishedGame } from './gameHistory'
import type { UserProfile } from './api/account'
import type { Color } from './api/types'
import { useFriends, usePresence } from './useFriends'
import { useCoachSettings } from './useCoachSettings'
import i18n from './i18n'
import { LanguageContext, useLanguage } from './i18n/useLanguage'

type Screen = 'home' | 'pgn-loader' | 'color-selection' | 'game' | 'profile' | 'repertoire-picker' | 'repertoire'

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [userColor, setUserColor] = useState<Color>('white')
  const [game, setGame] = useState<Chess>(new Chess())
  const [pendingPgn, setPendingPgn] = useState<string | null>(null)
  const [gameMode, setGameMode] = useState<GameMode>('training')
  // The game against Stockfish the colour selection leads to (without a PGN to analyse).
  const [pendingMode, setPendingMode] = useState<GameMode>('training')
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
    setScreen('home')
  }

  // Games against the engine (training games and repertoire play-outs) go to the history of the logged-in user.
  const saveFinishedGame = (game: FinishedGame) => {
    if (!user) return
    saveGame(historyPgn(game, user.username)).catch(err => console.error('Could not save the game:', err))
  }

  const handleLLMConfigChange = (config: LLMConfig | null) => {
    setLlmConfig(config)
    saveLLMConfig(config)
  }

  const handleNewGame = () => {
    setPendingMode('training')
    setScreen('color-selection')
    setPendingPgn(null)
  }

  const handleCoachedGame = () => {
    setPendingMode('coached')
    setScreen('color-selection')
    setPendingPgn(null)
  }

  const handleLoadPGN = () => {
    setScreen('pgn-loader')
  }

  const handlePGNLoaded = (pgn: string) => {
    setPendingPgn(pgn)
    setScreen('color-selection')
  }

  const handleColorSelected = (color: Color) => {
    setUserColor(color)
    
    if (pendingPgn) {
      const newGame = new Chess()
      try {
        newGame.loadPgn(pendingPgn)
        setGame(newGame)
        setGameMode('review')
      } catch (err) {
        console.error('Invalid PGN:', err)
        alert(i18n.t('pgnLoader.invalidStartingNew'))
        setGame(new Chess())
        setGameMode('training')
      }
      setPendingPgn(null)
    } else {
      setGame(new Chess())
      setGameMode(pendingMode)
    }
    
    setScreen('game')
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
          onReviewGame={handlePGNLoaded}
          onTrainRepertoire={handleRepertoireStart}
          onLogout={handleLogout}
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
          initialGame={game}
          userColor={userColor}
          mode={gameMode}
          llmConfig={llmConfig}
          coach={coach}
          onLLMConfigChange={handleLLMConfigChange}
          onGameFinished={(pgn, result) =>
            saveFinishedGame({ pgn, result, userColor, kind: gameMode === 'coached' ? 'coached' : 'training' })
          }
          // Another game of the same kind.
          onNewGame={gameMode === 'coached' ? handleCoachedGame : handleNewGame}
          onBackHome={handleBackHome}
        />
      )}

      {user && <FriendsBar state={friendsState} />}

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