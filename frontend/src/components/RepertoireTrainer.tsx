import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Chess } from 'chess.js'
import type { Move, Square } from 'chess.js'
import type { Arrow } from 'react-chessboard'
import ChessBoardView from './ChessBoardView'
import PlayerRow from './PlayerRow'
import BoardControls from './BoardControls'
import MoveList from './MoveList'
import CoachTextView from './CoachTextView'
import { useEngineGame } from '../useEngineGame'
import { useMoveNavigation } from '../useMoveNavigation'
import { ROOT, addMove, evaluationAt, fenAt, keepLine, lineEnd, lineTo, moveUci, treeFromGame } from '../moveTree'
import type { MoveTree, Navigation } from '../moveTree'
import { movesTo, theoryMoveTree, theoryNodes } from '../repertoire/theoryTree'
import MoveCoachPanel from './MoveCoachPanel'
import { useCoachTexts } from '../useCoachTexts'
import Modal from './Modal'
import LLMSettings from './LLMSettings'
import type { LLMConfig } from '../llmConfig'
import type { CoachSettings } from '../useCoachSettings'
import { fetchCoachOpeningIntro, fetchCoachTheoryMove } from '../api/coach'
import { fetchMoveAnalysis } from '../api/engine'
import { fetchGameStats } from '../api/report'
import type { GameStats } from '../api/report'
import { fetchRepertoireTree } from '../api/repertoire'
import { fetchCompletedLines, saveCompletedLine } from '../api/account'
import type { RepertoireNode, RepertoireTree } from '../api/repertoire'
import type { AnalysedMove, MoveAnalysis } from '../api/types'
import {
  classifyUserMove,
  groupLines,
  listLines,
  deepestOpening,
  expectedMoves,
  hintMove,
  isLineEnd,
  isUserTurn,
  pathKey,
  pickOpponentMove
} from '../repertoire/drill'
import { cloneGame, formatMoves, gameFromPgn, isPlyOf, moveNumberLabel, percent } from '../chess/utils'
import { AccuracyCard, ClassificationCounts } from './StatsSummary'
import { detectTermination, outcomeOf, pgnResult } from '../chess/outcome'
import type { FinishedGame } from '../gameHistory'
import type { Outcome } from '../chess/outcome'
import { classificationLabel, colorLabel, evaluationLabel } from '../i18n/labels'
import { Trans, useTranslation } from 'react-i18next'
import { errorText } from '../api/client'
import type { RepertoireSelection } from './RepertoirePicker'
import { playableMoves, resolvePgnLine } from '../pgnLinks'
import type { PgnMoveRef } from '../pgnLinks'
import LanguageSwitcher from './LanguageSwitcher'

type Phase = 'intro' | 'drill' | 'line-complete' | 'playout' | 'summary'

// Delay before the opponent's theoretical reply, so the user sees their own move land first.
const OPPONENT_DELAY_MS = 450
const MAX_LISTED_ERRORS = 5
// Above this many variation groups the progress list starts collapsed.
const MAX_OPEN_GROUPS = 20

interface PendingOffBook {
  game: Chess
  move: Move
  // Identifies the evaluation request, so a late answer for an older move is ignored.
  id: number
}

type PendingEval =
  | { status: 'loading' }
  | { status: 'done'; analysis: MoveAnalysis }
  | { status: 'error' }

interface MoveError {
  label: string
  expected: string[]
  count: number
}

interface Deviation {
  label: string
  played: string
  theory: string[]
  opening: string | null
}

interface SessionStats {
  userMoves: number
  firstTry: number
  linesCompleted: number
  errors: Record<string, MoveError>
}

// The game played against Stockfish once theory ends.
interface Playout {
  // Plies played inside theory: the accuracy covers the user's moves after them.
  theoryPlies: number
  finished: boolean
  // Translated when shown, so a language change also changes it.
  result: Outcome | null
  stats: GameStats | null
  statsLoading: boolean
  // Why the stats are missing, translated when shown (repertoire.playout.<code>).
  statsMessage: 'noMoves' | 'statsFailed' | null
}

const emptyStats = (): SessionStats => ({ userMoves: 0, firstTry: 0, linesCompleted: 0, errors: {} })

const ucisOf = (path: RepertoireNode[]) => path.slice(1).map(node => node.uci as string)

// The board's moves outside the play-out (the reference line during the presentation, then the line
// being drilled), with the lines the user opened from them, and the latest move of the line.
interface BoardLine {
  tree: MoveTree
  tip: string
}

function boardLine(game: Chess): BoardLine {
  const tree = treeFromGame(game)
  return { tree, tip: lineEnd(tree, ROOT) }
}

interface RepertoireTrainerProps {
  selection: RepertoireSelection
  llmConfig: LLMConfig | null
  // Whether the coach has LLM settings to use (this tab's or the profile's), and where they come from.
  coach: CoachSettings
  // Signed in: the completed lines are loaded and saved in the profile; otherwise they last for the session.
  signedIn: boolean
  onLLMConfigChange: (config: LLMConfig | null) => void
  // A play-out that ended with moves out of theory, for the game history.
  onPlayoutFinished?: (game: FinishedGame) => void
  // The learning path's next step, after a line, in the summary and after a play-out; refreshKey changes
  // each time a completed line is saved.
  nextStep?: (refreshKey: number) => ReactNode
  onChangeOpening: () => void
  // The header's way to the training plan (signed in only).
  planButton?: ReactNode
  onBackHome: () => void
}

export default function RepertoireTrainer({
  selection,
  llmConfig,
  coach,
  signedIn,
  onLLMConfigChange,
  onPlayoutFinished,
  nextStep,
  onChangeOpening,
  planButton,
  onBackHome
}: RepertoireTrainerProps) {
  const { t } = useTranslation()
  const { opening, color } = selection
  // Shown during the presentation, which the coach analyses: known from the selection, before the tree loads.
  const referenceGame = useMemo(() => gameFromPgn(opening.reference_line), [opening.reference_line])
  const referenceFen = referenceGame.fen()
  const [tree, setTree] = useState<RepertoireTree | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [phase, setPhase] = useState<Phase>('intro')
  // The coach's texts: the opening's presentation (intro) and each "why this move?" (theory:<moves>), per language.
  const coachTexts = useCoachTexts(llmConfig, coach.promptOnly)
  const intro = coachTexts.view('intro')
  const introIdle = !intro.text && !intro.loading && !intro.error
  const [llmSettingsOpen, setLlmSettingsOpen] = useState(false)
  const [game, setGame] = useState(() => new Chess())
  // Read and changed by handlers that add moves and then show them, in the same event.
  const lineRef = useRef<BoardLine>(boardLine(referenceGame))
  const [line, setLine] = useState(lineRef.current)
  const [path, setPath] = useState<RepertoireNode[]>([])
  // Wrong answers (or hints asked) at the current position: 1 highlights the piece, 2+ draws the arrow.
  const [attempts, setAttempts] = useState(0)
  const [completed, setCompleted] = useState<Set<string>>(() => new Set())
  // Lines saved in the profile this session: the learning path counts them.
  const [savedLines, setSavedLines] = useState(0)
  // When repeating a line, the opponent replays these moves.
  const [forcedLine, setForcedLine] = useState<string[] | null>(null)
  const [pending, setPending] = useState<PendingOffBook | null>(null)
  const [pendingEval, setPendingEval] = useState<PendingEval | null>(null)
  const [stats, setStats] = useState<SessionStats>(emptyStats)
  const [deviation, setDeviation] = useState<Deviation | null>(null)
  const [playout, setPlayout] = useState<Playout | null>(null)
  // The play-out being played, for its end: it may come in the same handler that started it.
  const playoutRef = useRef<Playout | null>(null)
  // The move "why this move?" stays on while the board shows a line cited in its answer.
  const [heldId, setHeldId] = useState<string | null>(null)

  const evalRequestRef = useRef(0)
  // The game against Stockfish after theory: only the user's moves are classified, for their accuracy.
  const playoutGame = useEngineGame({ userColor: color, analyse: 'user', onGameOver: next => finishPlayout(next, false) })
  const engineThinking = playoutGame.engineThinking

  const updateLine = (update: (current: BoardLine) => BoardLine) => {
    lineRef.current = update(lineRef.current)
    setLine(lineRef.current)
  }

  // The tree on the board: the play-out's once it starts, the line's before. The board follows its tip
  // (the latest move) until the user goes to another move.
  const shownTree = playout ? playoutGame.tree : line.tree
  const navigation = useMoveNavigation(shownTree, playout ? playoutGame.tipId : line.tip)
  const { cursorId, atTip } = navigation
  const updateShownTree = (update: (current: MoveTree) => MoveTree) => {
    if (playoutRef.current) playoutGame.updateTree(update)
    else updateLine(current => ({ ...current, tree: update(current.tree) }))
  }

  // Coach (LLM) presentation of the opening. Asked automatically when the screen opens with a LLM
  // configured, or right after one is configured in the settings dialog.
  const requestIntro = (config: LLMConfig | null = llmConfig) => {
    coachTexts.request('intro', llm => fetchCoachOpeningIntro(opening.name, color, referenceFen, llm), config)
  }

  // Runs once per screen (App remounts it for another opening or colour). The `active` flag drops the
  // answer of the effect StrictMode discards in development, so the LLM presentation is asked only once.
  useEffect(() => {
    let active = true
    fetchRepertoireTree(opening.name)
      .then(data => {
        if (!active) return
        setTree(data)
        setPath([data.tree])
        if (coach.source) requestIntro()
        if (!signedIn) return
        // Lines completed before (on this device or another one) count as done, as in the profile.
        fetchCompletedLines(opening.name, color)
          .then(lines => {
            if (active) setCompleted(prev => new Set([...prev, ...lines]))
          })
          .catch(err => console.error('Repertoire progress error:', err))
      })
      .catch(err => {
        if (!active) return
        console.error('Repertoire tree error:', err)
        setLoadError(err instanceof Error ? errorText(err) : t('repertoire.loadFailed'))
      })
    return () => {
      active = false
    }
    // Mount-only on purpose: later LLM setting changes go through the settings dialog's onSave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening.name])

  // --- coach (LLM): "why this move?" ---

  // The theory reached by each move on the board; the others are out of theory (marked in the move list).
  const inTheory = useMemo(() => (tree ? theoryNodes(shownTree, tree.tree) : null), [shownTree, tree])
  // The move to explain: the one on the board, or the one held while the board shows a line it cited.
  const explainedId = heldId !== null && heldId in shownTree.nodes ? heldId : cursorId
  const explained = explainedId !== ROOT && inTheory?.has(explainedId) ? shownTree.nodes[explainedId] : null
  const explainedUcis = explained ? lineTo(shownTree, explained.id).map(move => move.uci) : null
  // Explanations are kept per move, by the UCI path of the move.
  const explanationKey = explainedUcis ? `theory:${pathKey(explainedUcis)}` : null

  const requestExplanation = () => {
    if (!explainedUcis || !explanationKey) return
    coachTexts.request(explanationKey, llm => fetchCoachTheoryMove(opening.name, color, explainedUcis, llm))
  }

  const node = path[path.length - 1] as RepertoireNode | undefined
  const key = pathKey(ucisOf(path))
  const allLines = useMemo(() => (tree ? listLines(tree.tree) : []), [tree])
  const totalLines = allLines.length
  // SAN moves of the reference line: each line is labelled by the moves where it departs from it.
  // The tree's reference line is the selection's (both come from the same dataset lines).
  const referenceSans = useMemo(() => referenceGame.history(), [referenceGame])
  // The per-line details stay hidden until the user expands them; the summary line is always visible.
  const [progressOpen, setProgressOpen] = useState(false)
  // Where the user was when opening the session summary, so they can go back there.
  const [phaseBeforeSummary, setPhaseBeforeSummary] = useState<Phase | null>(null)
  const reached = deepestOpening(path)
  const userTurn = Boolean(node && isUserTurn(node, color))

  const startLine = (repeat: string[] | null) => {
    if (!tree) return
    playoutGame.stop()
    setForcedLine(repeat)
    setGame(new Chess())
    updateLine(() => boardLine(new Chess()))
    navigation.followTip()
    setHeldId(null)
    setPath([tree.tree])
    setAttempts(0)
    setPending(null)
    setPendingEval(null)
    setDeviation(null)
    playoutRef.current = null
    setPlayout(null)
    setPhase('drill')
  }

  // Plays a theoretical move (either side's) and detects the end of the line.
  const advance = (child: RepertoireNode) => {
    const next = cloneGame(game)
    const move = next.move(child.san as string)
    const nextPath = [...path, child]
    setGame(next)
    // The line's own move goes on as its main line, ahead of lines the user opened from there.
    updateLine(current => {
      const added = addMove(current.tree, current.tip, move, true)
      return { tree: added.tree, tip: added.id }
    })
    setPath(nextPath)
    setAttempts(0)

    if (isLineEnd(child)) {
      const leaf = pathKey(ucisOf(nextPath))
      setCompleted(prev => new Set(prev).add(leaf))
      if (signedIn) {
        saveCompletedLine(opening.name, color, leaf)
          .then(() => setSavedLines(n => n + 1))
          .catch(err => console.error('Could not save the line:', err))
      }
      setStats(prev => ({ ...prev, linesCompleted: prev.linesCompleted + 1 }))
      setPhase('line-complete')
    }
  }

  // The opponent replies with theory on its own turn.
  useEffect(() => {
    if (phase !== 'drill' || !node || pending || userTurn || isLineEnd(node)) return
    const timer = setTimeout(() => {
      const forced = forcedLine?.[path.length - 1] ?? null
      const reply = pickOpponentMove(node, key, completed, forced)
      if (reply) advance(reply)
    }, OPPONENT_DELAY_MS)
    return () => clearTimeout(timer)
    // advance reads the same state listed here; re-running on these changes is what schedules each reply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, node, pending, userTurn, key, completed, forcedLine])

  const recordError = () => {
    if (!node) return
    const expected = expectedMoves(node).map(child => child.san as string)
    setStats(prev => {
      const current = prev.errors[key]
      return {
        ...prev,
        errors: {
          ...prev.errors,
          [key]: { label: moveNumberLabel(node.ply), expected, count: (current?.count ?? 0) + 1 }
        }
      }
    })
  }

  // --- play-out: the game against Stockfish after theory ---

  const finishPlayout = async (finalGame: Chess, stopped: boolean) => {
    const sameGame = playoutGame.runToken()
    playoutGame.stop()
    setPlayout(prev => prev && {
      ...prev,
      finished: true,
      result: outcomeOf(finalGame, stopped ? 'stopped' : finalGame.isGameOver() ? detectTermination(finalGame) : 'ended', color),
      statsLoading: true,
      statsMessage: null
    })

    // The whole game goes to the history, theory moves included, once something was played out of theory.
    const playedPlies = lineTo(playoutGame.treeRef.current, playoutGame.tipRef.current).length
    if (playedPlies > (playoutRef.current?.theoryPlies ?? 0)) {
      onPlayoutFinished?.({
        pgn: finalGame.pgn(),
        result: !stopped && finalGame.isGameOver() ? pgnResult(finalGame, detectTermination(finalGame), color) : '*',
        userColor: color,
        opening: { eco: reached?.eco ?? opening.eco, name: reached?.name ?? opening.name }
      })
    }

    await playoutGame.waitForAnalyses()
    if (!sameGame()) return

    // Only the user's moves after theory are analysed, so the accuracy covers exactly those.
    const moves: AnalysedMove[] = lineTo(playoutGame.treeRef.current, playoutGame.tipRef.current)
      .filter(node => node.ply >= (playoutRef.current?.theoryPlies ?? 0) && isPlyOf(node.ply, color))
      .flatMap(node => (node.analysis ? [{ ply: node.ply, san: node.san, ...node.analysis }] : []))
    if (moves.length === 0) {
      setPlayout(prev => prev && { ...prev, statsLoading: false, statsMessage: 'noMoves' })
      return
    }
    try {
      const gameStats = await fetchGameStats({ user_color: color, pgn: finalGame.pgn(), moves, total_user_moves: moves.length })
      if (sameGame()) setPlayout(prev => prev && { ...prev, stats: gameStats, statsLoading: false })
    } catch (err) {
      console.error('Play-out stats error:', err)
      if (sameGame()) setPlayout(prev => prev && { ...prev, statsLoading: false, statsMessage: 'statsFailed' })
    }
  }

  // Starts the game against Stockfish from `fromGame`; the engine moves first when it is its turn.
  const enterPlayout = (fromGame: Chess, theoryPlies: number) => {
    const next: Playout = { theoryPlies, finished: false, result: null, stats: null, statsLoading: false, statsMessage: null }
    playoutRef.current = next
    setPlayout(next)
    setPhase('playout')
    navigation.followTip()
    setHeldId(null)
    playoutGame.start(fromGame)
    if (fromGame.isGameOver()) void finishPlayout(fromGame, false)
  }

  // --- drill input ---

  const onDrop = (from: Square, to: Square): boolean => {
    // Moves are played on the current position only, not while looking at another one.
    if (!atTip) return false
    if (phase === 'playout') return onPlayoutDrop(from, to)
    if (phase !== 'drill' || !node || pending || !userTurn || isLineEnd(node)) return false

    const next = cloneGame(game)
    let move: Move
    try {
      move = next.move({ from, to, promotion: 'q' })
    } catch {
      return false // illegal
    }

    const verdict = classifyUserMove(node, moveUci(move))
    if (verdict.kind === 'theory') {
      setStats(prev => ({
        ...prev,
        userMoves: prev.userMoves + 1,
        firstTry: prev.firstTry + (attempts === 0 ? 1 : 0)
      }))
      advance(verdict.child)
      return true
    }

    // Off-book: keep the move on the board and ask before leaving theory.
    const id = ++evalRequestRef.current
    setPending({ game: next, move, id })
    setPendingEval({ status: 'loading' })
    fetchMoveAnalysis(game.fen(), moveUci(move))
      .then(analysis => {
        if (evalRequestRef.current === id) setPendingEval({ status: 'done', analysis })
      })
      .catch(err => {
        console.error('Off-book evaluation error:', err)
        if (evalRequestRef.current === id) setPendingEval({ status: 'error' })
      })
    return true
  }

  const onPlayoutDrop = (from: Square, to: Square): boolean =>
    Boolean(playout && !playout.finished) && playoutGame.playUserMove(from, to)

  // "No": undo the move and guide the user back to theory.
  const stayInTheory = () => {
    evalRequestRef.current++
    setPending(null)
    setPendingEval(null)
    setAttempts(a => a + 1)
    recordError()
  }

  // "Yes": keep the move and play on against Stockfish from there.
  const leaveTheory = () => {
    if (!pending || !node) return
    evalRequestRef.current++
    setDeviation({
      label: `${moveNumberLabel(node.ply)} ${pending.move.san}`,
      played: pending.move.san,
      theory: expectedMoves(node).map(child => child.san as string),
      opening: reached?.name ?? null
    })
    setStats(prev => ({ ...prev, userMoves: prev.userMoves + 1 }))
    setGame(pending.game)
    const theoryPlies = path.length - 1
    const doneEval = pendingEval?.status === 'done' ? pendingEval.analysis : null
    setPending(null)
    setPendingEval(null)
    enterPlayout(pending.game, theoryPlies)
    // The deviating move is the first play-out move: reuse its evaluation when it already arrived.
    const deviatingId = playoutGame.tipRef.current
    if (doneEval) playoutGame.setMoveAnalysis(deviatingId, doneEval)
    else void playoutGame.analyse(deviatingId)
  }

  // Leaves the drill at the current position and plays it out against Stockfish.
  const playFromHere = () => enterPlayout(game, path.length - 1)

  const openSummary = () => {
    setPhaseBeforeSummary(phase)
    setPhase('summary')
  }

  // From the summary: back to the drill position or the game in progress, as they were left.
  const canResume = phaseBeforeSummary !== null && phaseBeforeSummary !== 'intro' && phaseBeforeSummary !== 'summary'
  const canPlayFromSummary = phaseBeforeSummary === 'drill' || phaseBeforeSummary === 'line-complete'

  const askHint = () => {
    setAttempts(a => a + 1)
    recordError()
  }

  // Hint visuals for the user's turn in the drill.
  // When training a chosen line, the hint points along it; otherwise towards lines not seen yet.
  const forcedUserMove = forcedLine && node ? node.children.find(c => c.uci === forcedLine[path.length - 1]) ?? null : null
  const hint =
    phase === 'drill' && atTip && node && userTurn && !pending && attempts > 0
      ? forcedUserMove ?? hintMove(node, key, completed)
      : null
  const hintFrom = hint?.uci?.slice(0, 2)
  const squareStyles: Record<string, CSSProperties> =
    hint && hintFrom ? { [hintFrom]: { boxShadow: 'inset 0 0 0 4px #e8c887', background: '#e8c88740' } } : {}
  const arrows: Arrow[] =
    hint?.uci && attempts >= 2 ? [{ startSquare: hint.uci.slice(0, 2), endSquare: hint.uci.slice(2, 4), color: '#e8c887' }] : []

  // --- moves the coach cites in PGN: links that show their position ---

  // A cited sequence is looked for on the board's tree (from the move being discussed), then in the whole
  // theory; the board shows it as a line opened from where it starts.
  const theoryTree = useMemo(() => (tree ? theoryMoveTree(tree.tree) : null), [tree])
  const pgnPlayable = (contextId?: string) => (startPly: number, sans: string[]) =>
    Math.max(playableMoves(shownTree, startPly, sans, contextId), theoryTree ? playableMoves(theoryTree, startPly, sans) : 0)

  const showPgnMove = (move: PgnMoveRef, contextId?: string) => {
    const boardTree = playoutRef.current ? playoutGame.treeRef.current : lineRef.current.tree
    const onBoard = resolvePgnLine(boardTree, move.startPly, move.sans, contextId)
    const inTheory = theoryTree ? resolvePgnLine(theoryTree, move.startPly, move.sans) : null
    // In the theory, the moves that lead to the sequence come along, played from the start.
    const found =
      onBoard && onBoard.moves.length >= (inTheory?.moves.length ?? 0)
        ? { parentId: onBoard.parentId, before: [], moves: onBoard.moves }
        : inTheory && theoryTree && { parentId: ROOT, before: movesTo(theoryTree, inTheory.parentId), moves: inTheory.moves }
    if (!found || move.index >= found.moves.length) return

    let id = found.parentId
    updateShownTree(current => {
      let next = current
      for (const played of [...found.before, ...found.moves.slice(0, move.index + 1)]) {
        ;({ tree: next, id } = addMove(next, id, played))
      }
      return next
    })
    navigation.goTo(id)
  }

  // Before the play-out, a line opened from the board (a link in the coach's text) is dropped once the
  // user is back at the current position: from there it would show the next theory moves, the answer the
  // drill asks for.
  const backAtLine = useCallback((id: string) => {
    if (playoutRef.current || id !== lineRef.current.tip) return
    lineRef.current = { ...lineRef.current, tree: keepLine(lineRef.current.tree, lineRef.current.tip) }
    setLine(lineRef.current)
  }, [])

  const selectMove = (id: string) => {
    navigation.goTo(id)
    setHeldId(null)
    backAtLine(id)
  }
  const navigateTo = navigation.onNavigate
  const onNavigate = useCallback(
    (action: Navigation) => {
      backAtLine(navigateTo(action))
      setHeldId(null)
    },
    [navigateTo, backAtLine]
  )

  const linesSeen = allLines.filter(line => completed.has(line.key)).length

  // "Sicilian Defense: Najdorf Variation, English Attack" under the Najdorf -> "English Attack".
  const shortName = (name: string) => {
    if (name === opening.name) return t('repertoire.progress.mainLine')
    return name.startsWith(opening.name) ? name.slice(opening.name.length).replace(/^[:,]\s*/, '') : name
  }

  // A line is labelled by the moves from where it departs from the reference line.
  const lineLabel = (sans: string[]) => {
    let from = 0
    while (from < sans.length && from < referenceSans.length && sans[from] === referenceSans[from]) from++
    if (from >= sans.length) from = Math.max(0, sans.length - 2) // the reference line itself, or a prefix of it
    return formatMoves(sans.slice(from), from)
  }

  const trainingKey = forcedLine ? pathKey(forcedLine) : null
  const trainingLine = trainingKey ? allLines.find(line => line.key === trainingKey) ?? null : null
  const groups = groupLines(allLines, completed, opening.name)

  const progressPanel = tree && totalLines > 0 && (
    <details
      className="repertoire-progress"
      open={progressOpen}
      onToggle={e => setProgressOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>
        <span className="repertoire-progress-head">
          <span>{t('repertoire.progress.title', { seen: linesSeen, total: totalLines, percent: percent(linesSeen, totalLines) })}</span>
          <small>{t(progressOpen ? 'repertoire.progress.hideDetails' : 'repertoire.progress.showDetails')}</small>
        </span>
        <span className="repertoire-bar"><span style={{ width: `${percent(linesSeen, totalLines)}%` }} /></span>
      </summary>
      <p className="message system">{t('repertoire.progress.explanation')}</p>
      {!signedIn && <p className="message system">{t('repertoire.progress.signInToSave')}</p>}
      {groups.map(group => (
        // Many groups (a whole family) start collapsed; few (a variation) start open.
        <details key={group.name} className="repertoire-group" open={groups.length <= MAX_OPEN_GROUPS}>
          <summary className="repertoire-group-head">
            <b>{shortName(group.name)}</b>
            <span className={group.done === group.lines.length ? 'done' : undefined}>
              {group.done}/{group.lines.length} · {percent(group.done, group.lines.length)}%
            </span>
          </summary>
          <ul>
            {group.lines.map(line => (
              <li key={line.key}>
                <button
                  className={[line.done && 'done', trainingKey === line.key && 'training'].filter(Boolean).join(' ') || undefined}
                  onClick={() => startLine(line.ucis)}
                  title={t(line.done ? 'repertoire.progress.repeat' : 'repertoire.progress.train')}
                >
                  <span className="repertoire-check">{line.done ? '✓' : '○'}</span>
                  <span>
                    {line.opening && line.opening.name !== group.name && (
                      <em>{line.opening.name.slice(group.name.length).replace(/^[:,]\s*/, '')}</em>
                    )}
                    {lineLabel(line.sans)}
                  </span>
                  {trainingKey === line.key && <small>{t('repertoire.progress.inTraining')}</small>}
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </details>
  )
  // The pieces the user may move: their own, on the current position, in the drill or the play-out.
  const movable: 'w' | 'b' | null =
    atTip && ((phase === 'drill' && userTurn && !pending) || (phase === 'playout' && !!playout && !playout.finished))
      ? color === 'white' ? 'w' : 'b'
      : null
  // A move awaiting confirmation (off theory) is shown on the board, not yet in the tree.
  const boardFen = pending ? pending.game.fen() : fenAt(shownTree, cursorId)
  const lastMove = pending ? pending.move : cursorId !== ROOT ? shownTree.nodes[cursorId] : undefined
  // The evaluation bar: only on the game against Stockfish once it is over (its moves are analysed while it is
  // played, but feedback stays hidden until the end, as in training).
  const evaluation = playout?.finished && !pending ? evaluationAt(shownTree, cursorId) : null
  const opponentColor = color === 'white' ? 'black' : 'white'

  const whyPanel = tree && phase !== 'intro' && (
    !explained ? (
      <div className="move-coach">
        <span className="eyebrow small">{t('repertoire.why.eyebrow')}</span>
        <p className="move-coach-target">{t('repertoire.why.pick')}</p>
      </div>
    ) : (
      <MoveCoachPanel
        eyebrow={t('repertoire.why.eyebrow')}
        target={
          <Trans
            i18nKey="repertoire.why.selected"
            values={{
              move: `${moveNumberLabel(explained.ply)} ${explained.san}`,
              who: t(isPlyOf(explained.ply, color) ? 'game.byUser' : 'game.byOpponent')
            }}
            components={{ b: <b /> }}
          />
        }
        askLabel={t('repertoire.why.ask')}
        expandable={t('coach.analysisTitle')}
        thinkingLabel={t('repertoire.why.thinking')}
        texts={coachTexts}
        textKey={explanationKey as string}
        onAsk={requestExplanation}
        onConfigureLLM={() => setLlmSettingsOpen(true)}
        // Its sequences start on the explained move's line; a click keeps the coach on that move while the
        // board shows the line.
        playable={pgnPlayable(explained.id)}
        onPlayMove={move => {
          setHeldId(explained.id)
          showPgnMove(move, explained.id)
        }}
      />
    )
  )

  const errorsList = Object.values(stats.errors).sort((a, b) => b.count - a.count).slice(0, MAX_LISTED_ERRORS)
  const firstTryRate = stats.userMoves > 0 ? percent(stats.firstTry, stats.userMoves) : null

  const stageTitle = {
    intro: t('repertoire.stage.intro'),
    drill: t(userTurn ? 'repertoire.stage.yourTurn' : 'repertoire.stage.opponentReplies'),
    'line-complete': t('repertoire.stage.lineComplete'),
    playout: playout?.finished
      ? t(`outcome.${playout.result ?? 'ended'}`)
      : t(engineThinking ? 'repertoire.stage.engineThinking' : 'repertoire.stage.playoutTurn'),
    summary: t('repertoire.stage.summary')
  }[phase]

  const playoutPanel = playout && (
    <div className="repertoire-coach">
      <span className="eyebrow small">{t('repertoire.playout.eyebrow')}</span>
      {!playout.finished && (
        <>
          <p className="message">
            {deviation
              ? <Trans i18nKey="repertoire.playout.leftTheory" values={{ move: deviation.label }} components={{ b: <b /> }} />
              : t('repertoire.playout.theoryEnded')}
          </p>
          <p className="message system">{t('repertoire.playout.goldMoves')}</p>
          {playoutGame.engineFailed && <div className="report-error"><p>⚠️ {t('repertoire.playout.engineFailed')}</p></div>}
          <div className="repertoire-actions">
            <button className="outline-btn full" onClick={() => finishPlayout(playoutGame.gameRef.current, true)}>{t('repertoire.playout.end')}</button>
            <button className="outline-btn full" onClick={() => startLine(null)}>{t('repertoire.playout.backToLines')}</button>
          </div>
        </>
      )}
      {playout.finished && (
        <>
          <p className="message"><b>{t(`outcome.${playout.result ?? 'ended'}`)}</b></p>
          {playout.statsLoading && <p className="message system">{t('repertoire.playout.calculating')}</p>}
          {playout.statsMessage && <p className="message system">{t(`repertoire.playout.${playout.statsMessage}`)}</p>}
          {playout.stats && (
            <>
              <AccuracyCard
                label={t('repertoire.playout.accuracy')}
                accuracy={playout.stats.accuracy}
                note={t('repertoire.playout.analysed', { count: playout.stats.analysed_moves })}
              />
              <ClassificationCounts counts={playout.stats.classification_counts} />
            </>
          )}
          <div className="repertoire-actions">
            <button className="primary-action full" onClick={() => startLine(null)}>{t('repertoire.playout.backToLines')}</button>
            <button className="outline-btn full" onClick={openSummary}>{t('repertoire.playout.seeSummary')}</button>
          </div>
          {nextStep?.(savedLines)}
        </>
      )}
    </div>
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
          {phase !== 'summary' && phase !== 'intro' && tree && (
            <button className="outline-btn" onClick={openSummary}>{t('repertoire.sessionSummary')}</button>
          )}
          <button className="outline-btn" onClick={() => setLlmSettingsOpen(true)}>{t('llm.title')}</button>
          <button className="outline-btn" onClick={onChangeOpening}>{t('repertoire.changeOpening')}</button>
        </div>
      </header>

      <div className="game-layout">
        <aside className="history-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow small">{t('repertoire.currentLine')}</span>
              <h2>{reached?.name ?? opening.name}</h2>
            </div>
          </div>
          <MoveList
            tree={shownTree}
            cursorId={cursorId}
            showBadges={false}
            onSelect={selectMove}
            marked={move => inTheory !== null && !inTheory.has(move.id)}
          />
        </aside>

        <section className="center-stage">
          <div className="stage-head">
            <div>
              <span className="eyebrow small">
                {t('repertoire.stageEyebrow', { detail: phase === 'playout' ? t('repertoire.outOfTheory') : opening.eco })}
              </span>
              <h1>{atTip ? stageTitle : t('game.reviewing')}</h1>
            </div>
          </div>

          <ChessBoardView
            position={boardFen}
            orientation={color}
            movable={movable}
            onMove={onDrop}
            lastMove={lastMove}
            squareStyles={squareStyles}
            arrows={arrows}
            evaluation={evaluation}
            above={
              <PlayerRow
                color={opponentColor}
                name={playout ? 'Stockfish' : t('game.opponent')}
                detail={playout && playoutGame.engineThinking && atTip ? t('game.engineThinking') : t(`common.${opponentColor}`)}
                thinking={Boolean(playout && playoutGame.engineThinking && atTip)}
                fen={boardFen}
              />
            }
            below={
              <>
                <PlayerRow color={color} name={t('game.you')} detail={t(`common.${color}`)} fen={boardFen} bottom />
                <BoardControls
                  canGoBack={cursorId !== ROOT}
                  canGoForward={cursorId !== lineEnd(shownTree, cursorId)}
                  keyboard={!llmSettingsOpen && !pending}
                  onNavigate={onNavigate}
                />
                {!atTip && (
                  <div className="repertoire-continue">
                    <p>{t('repertoire.browsing.notice')}</p>
                    <div>
                      <button className="outline-btn" onClick={() => selectMove(navigation.tipId)}>
                        {t(phase === 'intro' ? 'repertoire.browsing.backToReference' : 'repertoire.browsing.back')}
                      </button>
                    </div>
                  </div>
                )}
                {phase === 'line-complete' && atTip && (
                  <div className="repertoire-continue">
                    <p>
                      {reached
                        ? <Trans i18nKey="repertoire.lineComplete.endOfTheoryOf" values={{ name: reached.name }} components={{ b: <b /> }} />
                        : t('repertoire.lineComplete.endOfTheory')}
                    </p>
                    <div>
                      <button className="primary-action" onClick={playFromHere}>{t('repertoire.lineComplete.playFromHere')}</button>
                      <button className="outline-btn" onClick={() => startLine(null)}>{t('repertoire.lineComplete.nextLine')}</button>
                      <button className="outline-btn" onClick={() => startLine(ucisOf(path))}>{t('repertoire.lineComplete.repeatLine')}</button>
                    </div>
                  </div>
                )}
              </>
            }
          />

          {loadError && <div className="report-error"><p>⚠️ {loadError}</p></div>}
          {!tree && !loadError && <p className="message system">{t('repertoire.loadingTheory')}</p>}
        </section>

        <aside className="chat-panel">
          <div className="chat-head">
            <div className="bot-avatar">A</div>
            <div>
              <b>{t('repertoire.coachName')}</b>
              <span>
                {t('repertoire.coachSubtitle', {
                  side: colorLabel(t, color).toLocaleLowerCase(),
                  seen: linesSeen,
                  total: totalLines,
                  percent: percent(linesSeen, totalLines)
                })}
              </span>
            </div>
          </div>

          <div className="chat-content">
            {phase === 'intro' && (
              <div className="repertoire-coach">
                <span className="eyebrow small">{t('repertoire.intro.eyebrow', { eco: opening.eco })}</span>
                {!coach.source && introIdle && (
                  <>
                    <p className="message">{t('repertoire.intro.setUpLLM')}</p>
                    <button className="outline-btn full" onClick={() => setLlmSettingsOpen(true)}>{t('llm.title')}</button>
                  </>
                )}
                {coach.source && introIdle && (
                  <button className="outline-btn full" onClick={() => requestIntro()}>{t('repertoire.intro.present')}</button>
                )}
                <CoachTextView
                  texts={coachTexts}
                  textKey="intro"
                  sections
                  loadingLabel={t('repertoire.intro.preparing')}
                  onRetry={() => requestIntro()}
                  onConfigureLLM={() => setLlmSettingsOpen(true)}
                  playable={pgnPlayable()}
                  onPlayMove={move => showPgnMove(move)}
                />
                <div className="repertoire-actions">
                  <button className="primary-action full" onClick={() => startLine(null)} disabled={!tree}>
                    {t(intro.text ? 'repertoire.intro.start' : 'repertoire.intro.skip')}
                  </button>
                </div>
              </div>
            )}

            {phase === 'drill' && intro.text && (
              <details className="repertoire-intro">
                <summary>{t('repertoire.intro.collapsed')}</summary>
                <CoachTextView
                  texts={coachTexts}
                  textKey="intro"
                  sections
                  onRetry={() => requestIntro()}
                  onConfigureLLM={() => setLlmSettingsOpen(true)}
                  playable={pgnPlayable()}
                  onPlayMove={move => showPgnMove(move)}
                />
              </details>
            )}

            {phase === 'drill' && node && (
              <div className="repertoire-coach">
                {trainingLine && (
                  <p className="message">
                    <Trans
                      i18nKey="repertoire.drill.trainingLine"
                      values={{ name: shortName(trainingLine.opening?.name ?? opening.name), line: lineLabel(trainingLine.sans) }}
                      components={{ b: <b /> }}
                    />
                  </p>
                )}
                {userTurn ? (
                  <>
                    <p className="message">
                      {t('repertoire.drill.theoryMoves', { count: expectedMoves(node).length })}
                    </p>
                    {attempts === 1 && hint && (
                      <p className="message system">
                        {t(forcedUserMove ? 'repertoire.drill.hintChosenLine' : 'repertoire.drill.hintMainLine')}
                      </p>
                    )}
                    {attempts >= 2 && hint && (
                      <p className="message system">{t('repertoire.drill.arrow', { move: hint.san })}</p>
                    )}
                    {attempts < 2 && (
                      <button className="outline-btn full" onClick={askHint}>
                        {t(attempts === 0 ? 'repertoire.drill.showHint' : 'repertoire.drill.showMove')}
                      </button>
                    )}
                    <button className="outline-btn full" onClick={playFromHere}>
                      {t('repertoire.drill.playFromHere')}
                    </button>
                  </>
                ) : (
                  <p className="message system">{t('repertoire.drill.opponentThinking')}</p>
                )}
              </div>
            )}

            {phase === 'line-complete' && (
              <div className="repertoire-coach">
                <p className="message">
                  {reached
                    ? <Trans i18nKey="repertoire.lineComplete.doneOf" values={{ name: reached.name }} components={{ b: <b /> }} />
                    : t('repertoire.lineComplete.done')}
                </p>
                <p className="message system">
                  {linesSeen >= totalLines
                    ? t('repertoire.lineComplete.allSeen', { total: totalLines })
                    : t('repertoire.lineComplete.seen', { seen: linesSeen, total: totalLines })}
                </p>
                <p className="message system">{t('repertoire.lineComplete.chooseBelow')}</p>
                {nextStep?.(savedLines)}
              </div>
            )}

            {phase === 'playout' && playoutPanel}

            {phase === 'summary' && (
              <div className="repertoire-coach">
                <span className="eyebrow small">{t('repertoire.summary.eyebrow')}</span>
                <AccuracyCard
                  label={t('repertoire.summary.firstTry')}
                  accuracy={firstTryRate}
                  note={t('repertoire.summary.details', {
                    firstTry: stats.firstTry,
                    moves: stats.userMoves,
                    completed: stats.linesCompleted,
                    seen: linesSeen,
                    total: totalLines
                  })}
                />

                {errorsList.length > 0 && (
                  <div className="report-moments">
                    <span className="eyebrow small">{t('repertoire.summary.mostErrors')}</span>
                    {errorsList.map(error => (
                      <div key={error.label + error.expected.join()} className="repertoire-error">
                        <b>{error.label} {error.expected.join(' / ')}</b>
                        <span>{t('repertoire.summary.errors', { count: error.count })}</span>
                      </div>
                    ))}
                  </div>
                )}

                {deviation && (
                  <div className="report-opening">
                    <span>{t('repertoire.summary.leftTheory')}</span>
                    <b>{deviation.label}</b>
                    <small>
                      {deviation.opening
                        ? t('repertoire.summary.theoryHereOf', { moves: deviation.theory.join(', '), name: deviation.opening })
                        : t('repertoire.summary.theoryHere', { moves: deviation.theory.join(', ') })}
                    </small>
                  </div>
                )}

                {playout?.finished && (
                  <div className="report-opening">
                    <span>{t('repertoire.summary.playout')}</span>
                    <b>{t(`outcome.${playout.result ?? 'ended'}`)}</b>
                    {playout.stats?.accuracy != null && <small>{t('repertoire.summary.playoutAccuracy', { accuracy: playout.stats.accuracy })}</small>}
                  </div>
                )}

                <div className="repertoire-actions">
                  {canResume && phaseBeforeSummary && (
                    <button className="primary-action full" onClick={() => setPhase(phaseBeforeSummary)}>
                      {t(phaseBeforeSummary === 'playout'
                        ? (playout?.finished ? 'repertoire.summary.backToResult' : 'repertoire.summary.backToGame')
                        : 'repertoire.summary.backToDrill')}
                    </button>
                  )}
                  {canPlayFromSummary && (
                    <button className="outline-btn full" onClick={playFromHere}>
                      {t('repertoire.summary.playCurrent')}
                    </button>
                  )}
                  <button className={canResume ? 'outline-btn full' : 'primary-action full'} onClick={() => startLine(null)}>
                    {t('repertoire.summary.newLine')}
                  </button>
                  <button className="outline-btn full" onClick={onChangeOpening}>{t('repertoire.changeOpening')}</button>
                </div>
                {nextStep?.(savedLines)}
              </div>
            )}

            {whyPanel}

            {phase !== 'intro' && progressPanel}
          </div>
        </aside>
      </div>

      {llmSettingsOpen && (
        <LLMSettings
          config={llmConfig}
          profileSaved={coach.profileSaved}
          onSave={config => {
            onLLMConfigChange(config)
            setLlmSettingsOpen(false)
            // Still on the presentation without one: ask for it with the new settings (or the profile's).
            if (phase === 'intro' && (config || coach.profileSaved) && !intro.text && !intro.loading) {
              requestIntro(config)
            }
          }}
          onCancel={() => setLlmSettingsOpen(false)}
        />
      )}

      {pending && node && (
        <Modal
          eyebrow={t('repertoire.offBook.eyebrow')}
          title={t('repertoire.offBook.title')}
          description={t('repertoire.offBook.description', {
            move: `${moveNumberLabel(node.ply)} ${pending.move.san}`,
            name: reached?.name ?? opening.name
          })}
          onCancel={stayInTheory}
        >
          <div className="repertoire-offbook">
            <p>
              <Trans
                i18nKey="repertoire.offBook.theory"
                values={{ moves: expectedMoves(node).map(child => child.san).join(', ') }}
                components={{ b: <b /> }}
              />
            </p>
            {pendingEval?.status === 'loading' && <p className="message system">{t('repertoire.offBook.evaluating')}</p>}
            {pendingEval?.status === 'error' && <p className="message system">{t('repertoire.offBook.unavailable')}</p>}
            {pendingEval?.status === 'done' && (
              <p>
                {t('repertoire.offBook.evaluation', {
                  before: evaluationLabel(t, pendingEval.analysis.before_move_analysis.evaluation),
                  after: evaluationLabel(t, pendingEval.analysis.after_move_analysis.evaluation),
                  classification: classificationLabel(t, pendingEval.analysis.move_classification).toLocaleLowerCase(),
                  delta: pendingEval.analysis.move_delta
                })}
              </p>
            )}
          </div>
          <div className="repertoire-actions">
            <button className="primary-action full" onClick={stayInTheory}>{t('repertoire.offBook.stay')}</button>
            <button className="outline-btn full" onClick={leaveTheory}>{t('repertoire.offBook.leave')}</button>
          </div>
        </Modal>
      )}
    </main>
  )
}
