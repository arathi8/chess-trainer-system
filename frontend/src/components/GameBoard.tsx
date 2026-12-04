import { useState, useRef, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import type { Move } from 'chess.js'
import { Chess } from 'chess.js'
import type { Square } from 'chess.js'
import ChessBoardView from './ChessBoardView'
import LLMSettings from './LLMSettings'
import GameReport from './GameReport'
import MoveList from './MoveList'
import BoardControls from './BoardControls'
import ConfirmDialog from './ConfirmDialog'
import CoachTextView from './CoachTextView'
import MoveCoachPanel from './MoveCoachPanel'
import { useMoveNavigation } from '../useMoveNavigation'
import { useEngineGame } from '../useEngineGame'
import { useCoachTexts } from '../useCoachTexts'
import { useSlideOnShift } from '../useSlideOnShift'
import { useExitTransition } from '../useExitTransition'
import { fetchCoachMove, fetchCoachPosition, fetchCoachReport } from '../api/coach'
import type { ReportContext } from '../api/coach'
import { fetchGameStats } from '../api/report'
import type { GameStats } from '../api/report'
import { ApiError } from '../api/client'
import { saveAssessment, saveReview } from '../api/learningPath'
import type { Assessment, ReviewRef } from '../api/learningPath'
import type { AnalysedMove, Color, MoveAnalysis } from '../api/types'
import { detectTermination, importedOutcome, outcomeOf, pgnResult } from '../chess/outcome'
import type { Outcome, Termination } from '../chess/outcome'
import { isPlyOf } from '../chess/utils'
import { useTranslation } from 'react-i18next'
import type { LLMConfig } from '../llmConfig'
import type { CoachSettings } from '../useCoachSettings'
import { ROOT, addMove, fenAt, lineEnd, mainline, moveNumberLabel } from '../moveTree'
import type { MoveNode, Navigation } from '../moveTree'
import { playableMoves, resolvePgnLine } from '../pgnLinks'
import type { PgnMoveRef } from '../pgnLinks'
import LanguageSwitcher from './LanguageSwitcher'
import { importedPlayers } from '../gameHistory'
import { loadCommentMode, saveCommentMode } from '../commentMode'
import type { CommentMode } from '../commentMode'

// training: play Stockfish with feedback hidden until the end; coached: the same game, with the coach commenting
// the position after each opponent move (concepts, never a move to play); review: analyse an imported PGN
export type GameMode = 'training' | 'coached' | 'review'

// Engine analyses running at once when analysing an imported game.
const IMPORT_ANALYSIS_CONCURRENCY = 2
// Matches the .move-coach.leaving fade in index.css.
const COACH_FADE_OUT_MS = 150

interface GameBoardProps {
  initialGame?: Chess
  userColor: Color
  mode?: GameMode
  llmConfig: LLMConfig | null
  // Whether the coach has LLM settings to use (this tab's or the profile's), and where they come from.
  coach: CoachSettings
  onLLMConfigChange: (config: LLMConfig | null) => void
  // Called once when a game played against the engine ends, with its PGN and result (1-0, 0-1, 1/2-1/2); the
  // next step is shown once the promise it may return (saving the game) settles.
  onGameFinished?: (pgn: string, result: string) => Promise<void> | void
  // A training game played to assess the user's level: its stats go to /users/me/assessments.
  purpose?: 'assessment'
  // An imported game analysed for the learning path (the user's own or a famous one), recorded once its stats are in.
  review?: ReviewRef
  // An imported game the user studies rather than played (a famous game, another players' game): the same
  // analysis, with the coach speaking of its players by name instead of to the user as one of them. userColor is
  // then the side the stats are about.
  study?: boolean
  // The learning path's next step, under the report once the game is recorded; refreshKey changes when it is.
  nextStep?: (refreshKey: number) => ReactNode
  onNewGame: () => void
  // The header's way to the training plan (signed in only).
  planButton?: ReactNode
  onBackHome: () => void
}

type AnalysedNode = MoveNode & { analysis: MoveAnalysis }

const isAnalysed = (node: MoveNode): node is AnalysedNode => Boolean(node.analysis)

// The backend's message for a failed request; `fallback` when the failure is not the backend's answer.
const failureText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)


const MIN_MOVES_FOR_REPORT = 3

// A player's pawn. On the dark background the solid glyph (♟) reads as the light, white piece and
// the hollow one (♙) as the black piece, the reverse of their Unicode names.
const PlayerPiece = ({ color }: { color: Color }) => (
  <span className="player-piece" aria-hidden="true">{color === 'white' ? '♟' : '♙'}</span>
)

export default function GameBoard({
  initialGame,
  userColor,
  mode = 'training',
  llmConfig,
  coach,
  onLLMConfigChange,
  onGameFinished,
  purpose,
  review,
  study = false,
  nextStep,
  onNewGame,
  planButton,
  onBackHome
}: GameBoardProps) {
  const { t } = useTranslation()
  const [llmSettingsOpen, setLlmSettingsOpen] = useState(false)
  const [resignOpen, setResignOpen] = useState(false)

  const isReview = mode === 'review'
  const isCoached = mode === 'coached'
  const isAssessment = mode === 'training' && purpose === 'assessment'
  // An imported game's players, from its headers; sent to the coach when the game is studied.
  const [players] = useState(() => (isReview && initialGame ? importedPlayers(initialGame) : { white: null, black: null }))
  const studied = isReview && study ? players : undefined
  const opponentColor: Color = userColor === 'white' ? 'black' : 'white'
  // A studied game's player, by name or, without one, by colour.
  const playerLabel = (color: Color) => players[color] ?? t(`common.${color}`)
  const [commentMode, setCommentMode] = useState<CommentMode>(loadCommentMode)
  const changeCommentMode = (next: CommentMode) => {
    setCommentMode(next)
    saveCommentMode(next)
  }

  // Training game: feedback stays hidden until the game ends, then the report is shown.
  // An imported game starts in that post-game state.
  const [gameFinished, setGameFinished] = useState(isReview)
  // How the game ended, translated when shown (a language change also changes it).
  const [outcome, setOutcome] = useState<Outcome | null>(() =>
    isReview ? importedOutcome(initialGame?.getHeaders().Result) : null
  )
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null)
  // Opponent moves still unclassified after the game (imported games, or failed analyses in training).
  const [opponentAnalysing, setOpponentAnalysing] = useState(false)
  const [stats, setStats] = useState<GameStats | null>(null)
  // A studied game's other side's stats: its report covers both players.
  const [opponentStats, setOpponentStats] = useState<GameStats | null>(null)
  const [statsLoading, setStatsLoading] = useState(false)
  // Whether the user picked or navigated to a move after the game ended: the coach does not open on
  // the move selected by default.
  const [movePicked, setMovePicked] = useState(false)
  // Bumped by each pick in the history, even of the move already selected: scrolls to the coach.
  const [coachScrollRequest, setCoachScrollRequest] = useState(0)
  // The move the coach stays on after one of its PGN links is clicked: the board then shows the line
  // it cites, which the coach keeps explaining until the user picks a move in the history.
  const [coachHoldId, setCoachHoldId] = useState<string | null>(null)
  const [reportMessage, setReportMessage] = useState<string | null>(null)
  // The assessment this game made (its new rating), and whether the game was recorded where the learning
  // path counts it (history, assessments, reviews): the next step is fetched after that.
  const [assessment, setAssessment] = useState<Assessment | null>(null)
  const [recordedKey, setRecordedKey] = useState(0)

  // The game against Stockfish (or the imported one) and its tree of moves; both sides' moves are
  // classified in the background while the game goes on, for the history and the report.
  const engineGame = useEngineGame({
    initialGame,
    userColor,
    analyse: 'both',
    // In a coached game, the coach comments each position the opponent's move leads to (unless asked not to).
    onEngineMove: id => {
      if (isCoached && commentMode === 'every') commentPosition(id)
    }
  })
  const { game, gameRef, tree, treeRef, updateTree, analyse } = engineGame
  const isEngineThinking = engineGame.engineThinking
  // The move on the board: it follows the game as it is played, until the user navigates elsewhere.
  // A loaded game opens on its starting position, to be followed from the first move.
  const navigation = useMoveNavigation(tree, undefined, isReview ? ROOT : undefined)
  const { cursorId, goTo } = navigation

  // The coach's texts: each move's explanation (move:<id>) and the report, kept per language.
  const coachTexts = useCoachTexts(llmConfig, coach.promptOnly)

  // The moves of the game itself: the start of the mainline. After the game, moves played past its
  // end extend the mainline for analysis, but take no part in the report.
  const gameMoves = () => mainline(treeRef.current).slice(0, gameRef.current.history().length)

  // Refs, not state: the report is assembled after async work, where state would be stale.
  const finishedRef = useRef(isReview)
  const reportContextRef = useRef<ReportContext | null>(null)
  const autoAnalysisStartedRef = useRef(false)
  const gameStartedRef = useRef(false)
  const moveCoachRef = useRef<HTMLDivElement>(null)
  const reportSlideRef = useSlideOnShift<HTMLDivElement>()

  // Plies are 0-based half-moves: even = White's moves.
  const isUserPly = (ply: number) => isPlyOf(ply, userColor)

  useEffect(() => {
    // Guard: StrictMode runs effects twice in dev, which would request two opening engine moves.
    if (isReview || gameStartedRef.current) return
    gameStartedRef.current = true
    // The engine moves first when the user plays Black.
    engineGame.start(gameRef.current)
  }, [])

  // After the game the board is for analysis: a move played from any position opens a variation
  // there (or follows the one already played), and is classified like the game's moves.
  const playAnalysisMove = (sourceSquare: Square, targetSquare: Square): boolean => {
    let move: Move
    try {
      move = new Chess(fenAt(treeRef.current, cursorId)).move({ from: sourceSquare, to: targetSquare, promotion: 'q' })
    } catch {
      return false
    }

    const parentId = cursorId
    let id = parentId
    let isNew = false
    updateTree(current => {
      const added = addMove(current, parentId, move)
      id = added.id
      isNew = added.tree !== current
      return added.tree
    })
    goTo(id)
    if (isNew) void analyse(id)
    return true
  }

  const onDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    if (gameFinished) return playAnalysisMove(sourceSquare, targetSquare)

    // During the game, moves are played from the current position only, not while looking at an earlier one.
    if (!navigation.atTip) return false
    return engineGame.playUserMove(sourceSquare, targetSquare)
  }

  // The coach's comment on the position after an opponent move (position:<id>): its strategic concepts,
  // never a move to play.
  const commentPosition = (nodeId: string) => {
    const node = treeRef.current.nodes[nodeId]
    if (!node) return
    coachTexts.request(`position:${nodeId}`, llm => fetchCoachPosition(node.fen, userColor, node.san, llm))
  }

  // The coach explains one analysed move (either side's), anchored on its engine analysis.
  const explainMove = (node: MoveNode) => {
    if (!isAnalysed(node)) return
    coachTexts.request(`move:${node.id}`, llm =>
      fetchCoachMove(node.analysis, isUserPly(node.ply) ? 'user' : 'opponent', llm, studied)
    )
  }

  // Deterministic part of the report: fast, shown as soon as the game's analyses are in.
  const requestGameStats = async (finalGame: Chess, moves: AnalysedMove[], color: Color = userColor): Promise<GameStats | null> => {
    const colorCode = color === 'white' ? 'w' : 'b'
    const totalMoves = finalGame.history({ verbose: true }).filter(m => m.color === colorCode).length

    try {
      return await fetchGameStats({ user_color: color, pgn: finalGame.pgn(), moves, total_user_moves: totalMoves })
    } catch (err) {
      console.error('Game stats error:', err)
      setReportMessage(failureText(err, t('game.statsFailed')))
      return null
    }
  }

  // The coach's narrative, written by the LLM from the stats. Also the "retry" action.
  const requestCoachReport = () => {
    const context = reportContextRef.current
    if (!context) return
    coachTexts.request('report', llm => fetchCoachReport(context, llm))
  }

  // The analysed moves of one side of the game.
  const sideMoves = (color: Color): AnalysedMove[] =>
    gameMoves()
      .filter(node => isPlyOf(node.ply, color))
      .filter(isAnalysed)
      .map(node => ({ ply: node.ply, san: node.san, ...node.analysis }))

  const submitReport = async (finalGame: Chess, result: string, termination: string, imported: boolean): Promise<GameStats | null> => {
    const moves = sideMoves(userColor)

    if (moves.length < MIN_MOVES_FOR_REPORT) {
      setStatsLoading(false)
      setReportMessage(
        t('game.notEnoughMoves', { count: MIN_MOVES_FOR_REPORT })
      )
      return null
    }

    setStatsLoading(true)
    // A studied game's report is on the game, not on one player: both sides' stats.
    const otherMoves = studied ? sideMoves(opponentColor) : []
    const [gameStats, otherStats] = await Promise.all([
      requestGameStats(finalGame, moves),
      otherMoves.length > 0 ? requestGameStats(finalGame, otherMoves, opponentColor) : null
    ])
    setStatsLoading(false)
    if (!gameStats) return null

    setOpponentStats(otherStats)
    setStats(gameStats)
    reportContextRef.current = {
      stats: gameStats,
      result,
      termination,
      pgn: finalGame.pgn(),
      lenient_plies: engineGame.lenientPlies.current,
      imported,
      study: studied,
      opponent_stats: otherStats ?? undefined
    }
    requestCoachReport()
    return gameStats
  }

  // Records what the learning path counts from this game, then lets the next step show.
  const recordForPath = async (gameStats: GameStats | null, saved?: Promise<void> | void) => {
    await saved
    try {
      if (isAssessment && gameStats) setAssessment(await saveAssessment(gameStats, userColor))
      if (review && gameStats) await saveReview(review)
    } catch (err) {
      console.error('Could not record the game for the learning path:', err)
      setReportMessage(failureText(err, t('game.recordFailed')))
    }
    setRecordedKey(key => key + 1)
  }

  // Classifies every move of one side of the game that has no analysis yet, a few at a time.
  // Imported games are analysed this way; training games only use it to retry failed analyses.
  const analyseMoves = async (side: 'user' | 'opponent' | 'both', onProgress?: (done: number, total: number) => void) => {
    const queue = gameMoves()
      .filter(node => (side === 'both' || isUserPly(node.ply) === (side === 'user')) && !node.analysis)
      .map(node => node.id)

    const total = queue.length
    let done = 0
    onProgress?.(done, total)

    const worker = async () => {
      for (let nodeId = queue.shift(); nodeId; nodeId = queue.shift()) {
        await analyse(nodeId)
        done += 1
        onProgress?.(done, total)
      }
    }
    await Promise.all(Array.from({ length: IMPORT_ANALYSIS_CONCURRENCY }, worker))
  }

  const analyseOpponentMoves = async () => {
    setOpponentAnalysing(true)
    try {
      await analyseMoves('opponent')
    } finally {
      setOpponentAnalysing(false)
    }
  }

  const finishGame = async (termination: Termination) => {
    if (finishedRef.current) return
    finishedRef.current = true

    const finalGame = gameRef.current
    const result = pgnResult(finalGame, termination, userColor)
    setGameFinished(true)
    setMovePicked(false)
    setOutcome(outcomeOf(finalGame, termination, userColor))
    engineGame.stop()
    setStatsLoading(true)
    const saved = onGameFinished?.(finalGame.pgn(), result)

    // Moves were analysed during the game: wait for the last ones, then retry any that failed.
    // The badges appear now, with the stats, while the coach's report is generated.
    await engineGame.waitForAnalyses()
    await analyseMoves('user')

    analyseOpponentMoves()
    await recordForPath(await submitReport(finalGame, result, termination, false), saved)
  }

  // Analyses every user move of an imported PGN, then builds the same report as a training game.
  const analyseImportedGame = async () => {
    const importedGame = gameRef.current
    setReportMessage(null)

    // The user's moves first: the report needs them. The opponent's follow, while the report is generated.
    // A studied game's report covers both players: all its moves first.
    await analyseMoves(studied ? 'both' : 'user', (done, total) => setImportProgress({ done, total }))
    setImportProgress(null)

    if (!studied) analyseOpponentMoves()
    const termination = importedGame.isGameOver() ? detectTermination(importedGame) : 'imported game'
    await recordForPath(await submitReport(importedGame, importedGame.getHeaders().Result ?? '*', termination, true))
  }

  // A loaded game goes straight to analysis and the report.
  useEffect(() => {
    if (!isReview || autoAnalysisStartedRef.current) return
    autoAnalysisStartedRef.current = true
    analyseImportedGame()
  }, [])

  const confirmResign = () => {
    setResignOpen(false)
    finishGame('resignation')
  }

  useEffect(() => {
    if (game.isGameOver()) {
      finishGame(detectTermination(game))
    }
  }, [game])

  const viewingPast = !navigation.atTip

  // Navigating counts as picking a move: after the game, the coach opens for a classified one.
  const navigateTo = navigation.onNavigate
  const onNavigate = useCallback(
    (action: Navigation) => {
      navigateTo(action)
      setMovePicked(true)
    },
    [navigateTo]
  )

  // After the game, picking a move in the history (again, if it is already selected) brings the
  // per-move coach into view.
  const selectMove = (id: string) => {
    goTo(id)
    setCoachHoldId(null)
    setMovePicked(id !== ROOT)
    if (gameFinished && id !== ROOT) setCoachScrollRequest(n => n + 1)
  }

  // Runs after the render that placed the coach above the report.
  useEffect(() => {
    if (coachScrollRequest === 0) return
    moveCoachRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [coachScrollRequest])

  const resultLabel = outcome ? t(`outcome.${outcome}`) : ''

  // The move on the board: its squares are highlighted, and after the game the coach explains it (either side's).
  const selectedNode = cursorId !== ROOT ? tree.nodes[cursorId] : undefined

  const displayFen = fenAt(tree, cursorId)

  // The pieces the user may move: during the game their own (even while the engine thinks, to move once it
  // has replied) and only on the current position; after it, the side to move in any position shown.
  const movable: 'w' | 'b' | null = gameFinished
    ? (displayFen.split(' ')[1] as 'w' | 'b')
    : !viewingPast && !game.isGameOver() ? (userColor === 'white' ? 'w' : 'b') : null

  // A move the coach cites in PGN: its sequence is added to the history up to that move (reusing the
  // moves already there), the board shows that position, and the new moves are classified one at a
  // time (each analysis starts a Stockfish process).
  const playPgnMove = (move: PgnMoveRef, contextId?: string) => {
    const line = resolvePgnLine(treeRef.current, move.startPly, move.sans, contextId)
    if (!line || move.index >= line.moves.length) return

    let id = line.parentId
    const added: string[] = []
    updateTree(current => {
      let next = current
      for (const played of line.moves.slice(0, move.index + 1)) {
        const result = addMove(next, id, played)
        if (result.tree !== next) added.push(result.id)
        next = result.tree
        id = result.id
      }
      return next
    })
    goTo(id)
    setMovePicked(true)
    void (async () => {
      for (const nodeId of added) await analyse(nodeId)
    })()
  }


  // The per-move coach, above the report: shown when the user picks a move that is already
  // classified, whether or not the report is ready. It fades in when it appears and stays in place
  // (no fade) while the user moves between classified moves; when it goes away it fades out
  // showing the move it had.
  const heldNode = coachHoldId ? tree.nodes[coachHoldId] : undefined
  const pickedClassified = heldNode ?? (gameFinished && movePicked && selectedNode?.analysis ? selectedNode : undefined)
  const { value: coachNode, leaving: coachLeaving } = useExitTransition(pickedClassified, COACH_FADE_OUT_MS)
  const moveCoach = coachNode && (
    <MoveCoachPanel
      eyebrow={t('game.moveCoachEyebrow')}
      target={
        <>
          {t(heldNode ? 'game.analysedMove' : 'game.selectedMove')}: <b>{moveNumberLabel(coachNode.ply)} {coachNode.san}</b>
          {' '}({studied
            ? playerLabel(isUserPly(coachNode.ply) ? userColor : opponentColor)
            : t(isUserPly(coachNode.ply) ? 'game.byUser' : 'game.byOpponent')})
        </>
      }
      askLabel={t('game.explainMove')}
      thinkingLabel={t('game.analysing')}
      texts={coachTexts}
      textKey={`move:${coachNode.id}`}
      onAsk={() => explainMove(coachNode)}
      disabled={coachLeaving}
      notice={opponentAnalysing && <p className="message system">{t('game.classifyingOpponent')}</p>}
      leaving={coachLeaving}
      panelRef={moveCoachRef}
      onConfigureLLM={() => setLlmSettingsOpen(true)}
      // Its sequences start on the explained move's line; a click keeps the coach on that move while the
      // board shows the line.
      playable={(startPly, sans) => playableMoves(tree, startPly, sans, coachNode.id)}
      onPlayMove={move => {
        setCoachHoldId(coachNode.id)
        playPgnMove(move, coachNode.id)
      }}
    />
  )

  // The coached game's panel: the comment on the latest opponent move up to the move shown (navigating back
  // shows the comment of that moment), with the choice between commenting every move and on demand.
  let commentNode: MoveNode | undefined = selectedNode
  while (commentNode && isUserPly(commentNode.ply)) commentNode = tree.nodes[commentNode.parentId]
  const positionComment = isCoached && commentNode && (
    <MoveCoachPanel
      eyebrow={t('game.positionEyebrow')}
      target={
        <>
          {t('game.positionAfter')}: <b>{moveNumberLabel(commentNode.ply)} {commentNode.san}</b> ({t('game.byOpponent')})
        </>
      }
      askLabel={t('game.commentPosition')}
      thinkingLabel={t('game.commenting')}
      texts={coachTexts}
      textKey={`position:${commentNode.id}`}
      onAsk={() => commentNode && commentPosition(commentNode.id)}
      notice={
        <div className="comment-mode" role="group" aria-label={t('game.commentModeLabel')}>
          {(['every', 'on-demand'] as const).map(option => (
            <button
              key={option}
              className={option === commentMode ? 'active' : undefined}
              onClick={() => changeCommentMode(option)}
            >
              {t(option === 'every' ? 'game.commentEveryMove' : 'game.commentOnDemand')}
            </button>
          ))}
        </div>
      }
      onConfigureLLM={() => setLlmSettingsOpen(true)}
      playable={(startPly, sans) => playableMoves(tree, startPly, sans)}
      onPlayMove={move => playPgnMove(move)}
    />
  )

  return (
    <main className="game-shell">
      <header className="topbar">
        <button className="brand compact" onClick={onBackHome}>
          <span className="brand-mark">♞</span>
          <span>chess<span className="gold">trainer</span></span>
        </button>

        <div className="top-actions">
          <LanguageSwitcher />
          {planButton}
          {!gameFinished && (
            <button className="outline-btn" onClick={() => setResignOpen(true)}>
              {t('game.resign')}
            </button>
          )}
          <button className="outline-btn" onClick={onNewGame}>
            {t('game.newGame')}
          </button>
          <button className="outline-btn" onClick={() => setLlmSettingsOpen(true)}>
            {t('llm.title')}
          </button>
        </div>
      </header>

      <div className={`game-layout${gameFinished ? ' finished' : ''}`}>
        <aside className="history-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow small">{t('game.navigationEyebrow')}</span>
              <h2>{t('game.history')}</h2>
            </div>
          </div>

          <MoveList tree={tree} cursorId={cursorId} showBadges={gameFinished} onSelect={selectMove} />
        </aside>

        <section className="center-stage">
          <div className="stage-head">
            <div>
              <span className="eyebrow small">
                {t(studied ? 'game.studyEyebrow' : viewingPast ? 'game.reviewEyebrow' : gameFinished ? 'game.finishedEyebrow' : isCoached ? 'game.coachedEyebrow' : isAssessment ? 'game.assessmentEyebrow' : 'game.trainingEyebrow')}
              </span>

              <h1>
                {viewingPast
                  ? t('game.reviewing')
                  : gameFinished
                    ? resultLabel
                    : t(game.turn() === (userColor === 'white' ? 'w' : 'b') ? 'game.yourTurn' : 'game.opponent')}
              </h1>
            </div>
          </div>

          <ChessBoardView
            position={displayFen}
            orientation={userColor}
            movable={movable}
            onMove={onDrop}
            lastMove={selectedNode}
            above={
              <div className="players">
                <div>
                  <PlayerPiece color={userColor === 'white' ? 'black' : 'white'} />
                  <div>
                    <b>{studied ? playerLabel(opponentColor) : isReview ? players[opponentColor] ?? t('game.opponent') : 'Stockfish'}</b>
                    <small className={isEngineThinking && !viewingPast ? 'thinking' : undefined}>
                      {studied
                        ? t(`common.${opponentColor}`)
                        : t(isReview ? 'game.opponent' : isEngineThinking && !viewingPast ? 'game.engineThinking' : 'game.engine')}
                    </small>
                  </div>
                </div>
              </div>
            }
            below={
              <>
                <div className="players bottom">
                  <div>
                    <PlayerPiece color={userColor} />
                    <div>
                      <b>{studied ? playerLabel(userColor) : isReview ? players[userColor] ?? t('game.you') : t('game.you')}</b>
                      <small>{studied ? t(`common.${userColor}`) : t('game.player')}</small>
                    </div>
                  </div>
                </div>
                <BoardControls
                  canGoBack={cursorId !== ROOT}
                  canGoForward={cursorId !== lineEnd(tree, cursorId)}
                  keyboard={!llmSettingsOpen && !resignOpen}
                  onNavigate={onNavigate}
                />
              </>
            }
          />
        </section>

        <aside className="chat-panel">
          <div className="chat-head">
            <div className="bot-avatar">A</div>

            <div>
              <b>{t(gameFinished ? 'game.coachTitle' : isCoached ? 'game.coachedTitle' : isAssessment ? 'game.assessmentTitle' : 'game.trainingTitle')}</b>

              <span>
                <span className="live-dot" />
                {t(gameFinished ? 'game.coachSubtitle' : isCoached ? 'game.coachedSubtitle' : 'game.hiddenFeedback')}
              </span>
            </div>
          </div>

          <div className="chat-content">
            {!gameFinished && (
              <p className="message system">{t(isCoached ? 'game.coachedNotice' : isAssessment ? 'game.assessmentNotice' : 'game.trainingNotice')}</p>
            )}

            {studied && (
              <p className="message system">
                {t('game.studyNotice', { white: playerLabel('white'), black: playerLabel('black') })}
              </p>
            )}

            {positionComment}

            {importProgress && (
              <p className="message system" style={{ color: '#d0af68' }}>
                {studied
                  ? t('game.analysingStudy', { done: importProgress.done, total: importProgress.total })
                  : t('game.analysingImport', { done: importProgress.done, total: importProgress.total })}
              </p>
            )}

            {moveCoach}

            {gameFinished && !importProgress && (
              <div ref={reportSlideRef}>
                <GameReport
                  result={resultLabel}
                  study={studied && {
                    userColor,
                    user: playerLabel(userColor),
                    opponent: playerLabel(opponentColor),
                    opponentStats
                  }}
                  stats={stats}
                  statsLoading={statsLoading}
                  coach={stats && (
                    <CoachTextView
                      texts={coachTexts}
                      textKey="report"
                      loadingLabel={t('report.generating')}
                      retryLabel={t('report.regenerate')}
                      onRetry={requestCoachReport}
                      onConfigureLLM={() => setLlmSettingsOpen(true)}
                      playable={(startPly, sans) => playableMoves(tree, startPly, sans)}
                      onPlayMove={move => playPgnMove(move)}
                    />
                  )}
                  message={reportMessage}
                  onSelectMoment={(_fen, ply) => {
                    const node = mainline(tree).find(move => move.ply === ply)
                    if (node) selectMove(node.id)
                  }}
                />
                {assessment && (
                  <div className="report-opening assessment-result">
                    <span>{t('game.assessmentResult')}</span>
                    <b>{assessment.rating_after}</b>
                    <small>
                      {assessment.rating_before === null
                        ? t('game.assessmentFirst', { performance: assessment.performance })
                        : t('game.assessmentUpdate', { performance: assessment.performance, before: assessment.rating_before })}
                    </small>
                  </div>
                )}
                {recordedKey > 0 && nextStep?.(recordedKey)}
              </div>
            )}
          </div>
        </aside>
      </div>

      {resignOpen && (
        <ConfirmDialog
          eyebrow={t('game.resignEyebrow')}
          title={t('game.resignTitle')}
          description={t('game.resignDescription')}
          confirmLabel={t('game.resignConfirm')}
          onConfirm={confirmResign}
          onCancel={() => setResignOpen(false)}
        />
      )}

      {llmSettingsOpen && (
        <LLMSettings
          config={llmConfig}
          profileSaved={coach.profileSaved}
          onSave={config => {
            onLLMConfigChange(config)
            setLlmSettingsOpen(false)
          }}
          onCancel={() => setLlmSettingsOpen(false)}
        />
      )}
    </main>
  )
}