import { useState, useRef, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import type { Move } from 'chess.js'
import { Chess } from 'chess.js'
import type { Square } from 'chess.js'
import ChessBoardView from './ChessBoardView'
import PlayerRow from './PlayerRow'
import EvalGraph from './EvalGraph'
import type { EvalGraphPoint } from './EvalGraph'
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
import { useGameArchive } from '../useGameArchive'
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
import type { AnalysisTarget, CoachTextKind, SavedAnalysis, SavedMoveAnalysis } from '../api/analyses'
import type { Language } from '../i18n'
import { detectTermination, importedOutcome, outcomeOf, pgnResult } from '../chess/outcome'
import type { Outcome, Termination } from '../chess/outcome'
import { isPlyOf } from '../chess/utils'
import { useTranslation } from 'react-i18next'
import type { LLMConfig } from '../llmConfig'
import type { CoachSettings } from '../useCoachSettings'
import { ROOT, addMove, evaluationAt, fenAt, lineEnd, mainline, moveNumberLabel, nodeAtPath, pathOf, setAnalysis } from '../moveTree'
import type { MoveNode, MoveTree, Navigation } from '../moveTree'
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
  // next step is shown once the promise it may return (saving the game, with its id in the history) settles.
  onGameFinished?: (pgn: string, result: string) => Promise<number | null> | void
  // Signed in: what is worked out on the game is saved, so it opens again as it was. `archive` is the analysed
  // game's record (an imported, own or famous game); a game against the engine gets one when it ends.
  archive?: AnalysisTarget
  saveAnalysis?: boolean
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

// Where a coach text of the screen is saved: the report, or a move's text against the move's path.
function savedTextTarget(tree: MoveTree, key: string): { kind: CoachTextKind; target: string } | null {
  if (key === 'report') return { kind: 'report', target: '' }
  const [kind, id] = key.split(':')
  if ((kind !== 'move' && kind !== 'position') || !tree.nodes[id]) return null
  return { kind, target: pathOf(tree, id) }
}

// The tree with a saved analysis put back: each saved move analysis on its move (re-adding the variations it was
// on), and the coach's texts by the screen's keys. Moves that do not fit the game are skipped.
function restoreSaved(tree: MoveTree, saved: SavedAnalysis) {
  let next = tree
  for (const { path, analysis } of saved.moves) {
    const at = nodeAtPath(next, path)
    if (at) next = setAnalysis(at.tree, at.id, analysis)
  }
  const texts: Record<string, Partial<Record<Language, string>>> = {}
  for (const { kind, target, language, text } of saved.texts) {
    let key = 'report'
    if (kind !== 'report') {
      const at = nodeAtPath(next, target)
      if (!at) continue
      next = at.tree
      key = `${kind}:${at.id}`
    }
    texts[key] = { ...texts[key], [language]: text }
  }
  return { tree: next, texts }
}

// Every move analysed on the tree (the game's and its variations'), by path, as they are saved.
const savedMoves = (tree: MoveTree): SavedMoveAnalysis[] =>
  Object.values(tree.nodes)
    .filter(isAnalysed)
    .map(node => ({ path: pathOf(tree, node.id), analysis: node.analysis }))

// What the report is written from besides the stats, kept to write it again (or regenerate it) as it was.
interface ReportArgs {
  result: string
  termination: string
  imported: boolean
  lenientPlies: number[]
}

// The backend's message for a failed request; `fallback` when the failure is not the backend's answer.
const failureText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)


const MIN_MOVES_FOR_REPORT = 3

export default function GameBoard({
  initialGame,
  userColor,
  mode = 'training',
  llmConfig,
  coach,
  onLLMConfigChange,
  onGameFinished,
  archive,
  saveAnalysis = false,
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
  // What the report is written from besides its stats; set once the report is worked out (or restored).
  const [reportArgs, setReportArgs] = useState<ReportArgs | null>(null)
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

  // The saved analysis of the game (signed in): what is worked out is saved as it comes.
  const gameArchive = useGameArchive()
  const archiving = Boolean(archive) || saveAnalysis
  // How many move analyses this screen got back from a saved analysis (null: nothing was restored).
  const [restored, setRestored] = useState<number | null>(null)

  // The coach's texts: each move's explanation (move:<id>), each position's comment (position:<id>) and the
  // report, kept per language; each one written is saved against the move's path, which outlives the node's id.
  const coachTexts = useCoachTexts(llmConfig, coach.promptOnly, (key, language, text) => {
    if (!archiving) return
    const target = savedTextTarget(treeRef.current, key)
    if (target) gameArchive.saveText({ ...target, language, text })
  })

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

  // The report's context, from its stats and what it is written from.
  const reportContext = (finalGame: Chess, args: ReportArgs, gameStats: GameStats, otherStats: GameStats | null): ReportContext => ({
    stats: gameStats,
    result: args.result,
    termination: args.termination,
    pgn: finalGame.pgn(),
    lenient_plies: args.lenientPlies,
    imported: args.imported,
    study: studied,
    opponent_stats: otherStats ?? undefined
  })

  const submitReport = async (finalGame: Chess, args: ReportArgs): Promise<GameStats | null> => {
    setReportArgs(args)
    setReportMessage(null)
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
    reportContextRef.current = reportContext(finalGame, args, gameStats, otherStats)
    requestCoachReport()
    return gameStats
  }

  // "Calculate again" when the stats could not be worked out: the moves still without analysis are analysed
  // again, then the stats and the report. The learning path records the game now, as it could not before.
  const retryReport = async () => {
    const args = reportArgs
    if (!args) return
    // With stats already in, the game was recorded then: recording it again would count it twice.
    const recorded = stats !== null
    setReportMessage(null)
    setStatsLoading(true)
    await analyseMoves(studied ? 'both' : 'user')
    const gameStats = await submitReport(gameRef.current, args)
    if (!recorded) await recordForPath(gameStats)
  }

  // Records what the learning path counts from this game, then lets the next step show.
  const recordForPath = async (gameStats: GameStats | null, saved?: Promise<unknown> | void) => {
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
    const args = { result, termination, imported: false, lenientPlies: engineGame.lenientPlies.current }
    await recordForPath(await submitReport(finalGame, args), saved)

    // Signed in, the game is in the history now: what was worked out on it is saved with it (the texts written
    // meanwhile, such as the coached game's comments, were waiting for this record).
    const gameId = saveAnalysis ? await saved : null
    if (typeof gameId === 'number') {
      await gameArchive.open({ source: 'own', ref: String(gameId), user_color: userColor, study: false })
    }
  }

  // The moves the report is about: the user's, or both sides' in a studied game.
  const reportMoves = () => gameMoves().filter(node => studied || isUserPly(node.ply))

  // Analyses every move of an imported PGN the report needs and has no analysis yet (a saved analysis brings the
  // others), then builds the same report as a training game. The saved stats and report are kept when no move
  // they rest on was analysed now; otherwise they are worked out again from the complete analyses.
  const analyseImportedGame = async (saved: SavedAnalysis | null) => {
    const importedGame = gameRef.current
    setReportMessage(null)
    const analysedBefore = reportMoves().filter(isAnalysed).length

    // The user's moves first: the report needs them. The opponent's follow, while the report is generated.
    // A studied game's report covers both players: all its moves first.
    // The progress counts the moves already analysed (restored from a saved analysis), so only what is missing
    // is seen being worked out, not the whole game again.
    await analyseMoves(studied ? 'both' : 'user', (done, total) =>
      setImportProgress(total > 0 ? { done: analysedBefore + done, total: analysedBefore + total } : null)
    )
    setImportProgress(null)

    if (!studied) analyseOpponentMoves()
    const savedContext = saved?.report_context
    const args: ReportArgs = savedContext
      ? { ...savedContext, lenientPlies: savedContext.lenient_plies }
      : {
          result: importedGame.getHeaders().Result ?? '*',
          termination: importedGame.isGameOver() ? detectTermination(importedGame) : 'imported game',
          imported: true,
          lenientPlies: []
        }

    const unchanged = reportMoves().filter(isAnalysed).length === analysedBefore
    if (saved?.stats && unchanged) {
      setReportArgs(args)
      setStats(saved.stats)
      setOpponentStats(saved.opponent_stats)
      setStatsLoading(false)
      reportContextRef.current = reportContext(importedGame, args, saved.stats, saved.opponent_stats)
      // A report saved in any language is shown (translated if need be); without one it is written now.
      if (!saved.texts.some(text => text.kind === 'report')) requestCoachReport()
      await recordForPath(saved.stats)
      return
    }
    await recordForPath(await submitReport(importedGame, args))
  }

  // A loaded game goes straight to analysis and the report, from what was saved on it if anything was.
  const openReview = async () => {
    setStatsLoading(true)
    const saved = archive ? await gameArchive.open(archive) : null
    if (saved) {
      const { tree: restoredTree, texts } = restoreSaved(treeRef.current, saved)
      updateTree(() => restoredTree)
      coachTexts.seed(texts)
      const restoredMoves = Object.values(restoredTree.nodes).filter(isAnalysed).length
      if (restoredMoves > 0 || saved.stats !== null || saved.texts.length > 0) setRestored(restoredMoves)
    }
    await analyseImportedGame(saved)
  }

  useEffect(() => {
    if (!isReview || autoAnalysisStartedRef.current) return
    autoAnalysisStartedRef.current = true
    void openReview()
  }, [])

  // Once the game has its record, Stockfish's results are saved as they come: each move analysed (the opponent's
  // after the report, the variations the user explores), the stats and what the report is written from.
  const { attached: archiveAttached, saveEngine } = gameArchive
  useEffect(() => {
    if (!archiveAttached) return
    saveEngine({
      moves: savedMoves(tree),
      stats,
      opponent_stats: opponentStats,
      report_context: reportArgs && {
        result: reportArgs.result,
        termination: reportArgs.termination,
        lenient_plies: reportArgs.lenientPlies,
        imported: reportArgs.imported
      }
    })
  }, [archiveAttached, saveEngine, tree, stats, opponentStats, reportArgs])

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
  // The bar beside the board: Stockfish's evaluation of the position shown, once the game is over (hidden while
  // training, like every other feedback) and only where the engine has looked at it.
  const evaluation = gameFinished ? evaluationAt(tree, cursorId) : null

  // The report's evaluation graph: the starting position and the position after each of the game's moves.
  const graphMoves = mainline(tree).slice(0, game.history().length)
  const startPly = (graphMoves[0]?.ply ?? 0) - 1
  const graphPoints: EvalGraphPoint[] = [
    { ply: startPly, san: null, fen: tree.startFen, evaluation: evaluationAt(tree, ROOT), classification: null },
    ...graphMoves.map(node => ({
      ply: node.ply,
      san: node.san,
      fen: node.fen,
      evaluation: evaluationAt(tree, node.id),
      classification: node.analysis?.move_classification ?? null
    }))
  ]
  const graphCurrentPly =
    cursorId === ROOT ? startPly : graphMoves.some(node => node.id === cursorId) ? tree.nodes[cursorId].ply : null
  // A move of the game by its ply, from the report (the graph, a key moment); before the first, the start.
  const selectGamePly = (ply: number) => selectMove(graphMoves.find(move => move.ply === ply)?.id ?? ROOT)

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
      expandable={t('coach.analysisTitle')}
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

  // A move picked after the game that Stockfish has not analysed (its analysis failed, or it is still waiting in
  // the queue): said so instead of hiding the coach, with a way to analyse it now.
  const unanalysedNode = gameFinished && movePicked && !heldNode && selectedNode && !selectedNode.analysis ? selectedNode : undefined
  const unanalysedWaiting = unanalysedNode && (
    engineGame.analysingIds.has(unanalysedNode.id) ||
    importProgress !== null ||
    (opponentAnalysing && !isUserPly(unanalysedNode.ply))
  )
  const unanalysedPanel = unanalysedNode && (
    <div className="move-coach">
      <span className="eyebrow small">{t('game.moveCoachEyebrow')}</span>
      <p className="move-coach-target">
        {t('game.selectedMove')}: <b>{moveNumberLabel(unanalysedNode.ply)} {unanalysedNode.san}</b>
      </p>
      {unanalysedWaiting ? (
        <p className="message system">{t('game.moveAnalysing')}</p>
      ) : (
        <>
          <p className="message system">{t('game.moveNotAnalysed')}</p>
          <button className="outline-btn move-coach-btn" onClick={() => void analyse(unanalysedNode.id)}>
            {t('game.analyseMove')}
          </button>
        </>
      )}
    </div>
  )

  // The report's way out when part of it is not worked out: the stats could not be computed, or moves were
  // analysed after them (they can be worked out again with those moves).
  const reportAnalysedMoves = mainline(tree)
    .slice(0, game.history().length)
    .filter(node => node.analysis && (studied || isUserPly(node.ply))).length
  const statsAnalysedMoves = (stats?.analysed_moves ?? 0) + (studied ? opponentStats?.analysed_moves ?? 0 : 0)
  const statsOutdated = stats !== null && !statsLoading && reportAnalysedMoves > statsAnalysedMoves
  const canRetryStats = stats === null && !statsLoading && importProgress === null && reportArgs !== null
  const reportActions = (canRetryStats || statsOutdated) && (
    <div className="report-error">
      {statsOutdated && <p>{t('game.statsOutdated')}</p>}
      <div>
        <button className="outline-btn" onClick={() => void retryReport()}>
          {t(statsOutdated ? 'game.updateStats' : 'game.retryStats')}
        </button>
      </div>
    </div>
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
            evaluation={evaluation}
            above={
              <PlayerRow
                color={opponentColor}
                name={studied ? playerLabel(opponentColor) : isReview ? players[opponentColor] ?? t('game.opponent') : 'Stockfish'}
                detail={
                  studied
                    ? t(`common.${opponentColor}`)
                    : t(isReview ? 'game.opponent' : isEngineThinking && !viewingPast ? 'game.engineThinking' : 'game.engine')
                }
                thinking={isEngineThinking && !viewingPast}
                fen={displayFen}
              />
            }
            below={
              <>
                <PlayerRow
                  color={userColor}
                  name={studied ? playerLabel(userColor) : isReview ? players[userColor] ?? t('game.you') : t('game.you')}
                  detail={studied ? t(`common.${userColor}`) : t('game.player')}
                  fen={displayFen}
                  bottom
                />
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
            {!moveCoach && unanalysedPanel}

            {gameFinished && restored !== null && (
              <p className="message system">{t('game.savedAnalysisLoaded', { count: restored })}</p>
            )}
            {gameArchive.saveFailed && <p className="message system">{t('game.analysisSaveFailed')}</p>}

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
                      sections
                      loadingLabel={t('report.generating')}
                      retryLabel={t('report.regenerate')}
                      onRetry={requestCoachReport}
                      onConfigureLLM={() => setLlmSettingsOpen(true)}
                      playable={(startPly, sans) => playableMoves(tree, startPly, sans)}
                      onPlayMove={move => playPgnMove(move)}
                    />
                  )}
                  message={reportMessage}
                  actions={reportActions}
                  graph={
                    graphPoints.filter(point => point.evaluation).length >= 2 && (
                      <EvalGraph points={graphPoints} currentPly={graphCurrentPly} onSelect={selectGamePly} />
                    )
                  }
                  onSelectMoment={(_fen, ply) => selectGamePly(ply)}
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