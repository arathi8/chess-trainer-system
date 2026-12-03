import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Chess } from 'chess.js'
import type { Move, Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { Arrow } from 'react-chessboard'
import CoachMarkdown from './CoachMarkdown'
import Modal from './Modal'
import LLMSettings from './LLMSettings'
import type { LLMConfig } from '../llmConfig'
import type { CoachSettings } from '../useCoachSettings'
import { fetchCoachOpeningIntro, fetchCoachTheoryMove } from '../api/coach'
import { fetchEngineMove, fetchMoveAnalysis } from '../api/engine'
import { fetchGameStats } from '../api/report'
import type { GameStats } from '../api/report'
import { fetchRepertoireTree } from '../api/repertoire'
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
import { cloneGame, formatMoves, moveNumberLabel, moveToUci, plyFromFen } from '../chess/utils'
import { CLASSIFICATIONS } from '../chess/classifications'
import { detectTermination, outcomeOf } from '../chess/outcome'
import type { Outcome } from '../chess/outcome'
import { classificationLabel, evaluationLabel } from '../i18n/labels'
import { Trans, useTranslation } from 'react-i18next'
import { errorText } from '../api/client'
import type { RepertoireSelection } from './RepertoirePicker'
import { resolvePgnOnLines } from '../pgnLinks'
import type { PgnMoveRef } from '../pgnLinks'

type Phase = 'intro' | 'drill' | 'line-complete' | 'playout' | 'summary'

// A coach (LLM) answer: the opening presentation or a "why this move?" explanation.
type CoachText =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; text: string }
  | { status: 'error'; message: string }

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
  // Plies played inside theory; later moves are highlighted in the move list.
  theoryPlies: number
  finished: boolean
  // Translated when shown, so a language change also changes it.
  result: Outcome | null
  stats: GameStats | null
  statsLoading: boolean
  // Why the stats are missing, translated when shown (repertoire.playout.<code>).
  statsMessage: 'noMoves' | 'statsFailed' | 'engineFailed' | null
}

const emptyStats = (): SessionStats => ({ userMoves: 0, firstTry: 0, linesCompleted: 0, errors: {} })

const ucisOf = (path: RepertoireNode[]) => path.slice(1).map(node => node.uci as string)

// Position at the end of a PGN line (the opening's reference line), shown during the presentation.
function fenAfter(pgn: string): string {
  const game = new Chess()
  try {
    game.loadPgn(pgn)
  } catch {
    // Dataset lines are validated by the backend; keep the starting position otherwise.
  }
  return game.fen()
}

// A position the coach cites, shown on the board until the user goes back to the training.
interface Preview {
  fen: string
  from: string
  to: string
  // The moves played to reach it, from the clicked sequence's first move: '6. Be3 e5 7. Nb3'.
  label: string
  // The board it replaced (phase and position): once the training moves on, the preview is dropped.
  basis: string
}

const PREVIEW_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(155, 199, 0, 0.41)' }

interface RepertoireTrainerProps {
  selection: RepertoireSelection
  llmConfig: LLMConfig | null
  // Whether the coach has LLM settings to use (this tab's or the profile's), and where they come from.
  coach: CoachSettings
  onLLMConfigChange: (config: LLMConfig | null) => void
  onChangeOpening: () => void
  onBackHome: () => void
}

export default function RepertoireTrainer({
  selection,
  llmConfig,
  coach,
  onLLMConfigChange,
  onChangeOpening,
  onBackHome
}: RepertoireTrainerProps) {
  const { t } = useTranslation()
  const { opening, color } = selection
  // Shown during the presentation, which the coach analyses: known from the selection, before the tree loads.
  const referenceFen = useMemo(() => fenAfter(opening.reference_line), [opening.reference_line])
  const [tree, setTree] = useState<RepertoireTree | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [phase, setPhase] = useState<Phase>('intro')
  const [intro, setIntro] = useState<CoachText>({ status: 'idle' })
  // Index (0-based ply) of the theory move selected in the move list, for "why this move?".
  const [selectedPly, setSelectedPly] = useState<number | null>(null)
  // Explanations already asked in this session, keyed by the UCI path of the move.
  const [explanations, setExplanations] = useState<Record<string, CoachText>>({})
  const [llmSettingsOpen, setLlmSettingsOpen] = useState(false)
  const [game, setGame] = useState(() => new Chess())
  const [path, setPath] = useState<RepertoireNode[]>([])
  // Wrong answers (or hints asked) at the current position: 1 highlights the piece, 2+ draws the arrow.
  const [attempts, setAttempts] = useState(0)
  const [completed, setCompleted] = useState<Set<string>>(() => new Set())
  // When repeating a line, the opponent replays these moves.
  const [forcedLine, setForcedLine] = useState<string[] | null>(null)
  const [pending, setPending] = useState<PendingOffBook | null>(null)
  const [pendingEval, setPendingEval] = useState<PendingEval | null>(null)
  const [stats, setStats] = useState<SessionStats>(emptyStats)
  const [deviation, setDeviation] = useState<Deviation | null>(null)
  const [playout, setPlayout] = useState<Playout | null>(null)
  const [engineThinking, setEngineThinking] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)

  const evalRequestRef = useRef(0)
  // Latest position, read by async engine replies (state captured in their closures would be stale).
  const gameRef = useRef(game)
  // Bumped whenever a play-out starts or is abandoned, so replies and stats from an old one are dropped.
  const playoutRunRef = useRef(0)
  // Run id of the play-out that has ended; its late engine replies are ignored.
  const finishedRunRef = useRef(-1)
  const playoutAnalysesRef = useRef<Map<number, AnalysedMove>>(new Map())
  const pendingAnalysesRef = useRef<Set<Promise<void>>>(new Set())

  useEffect(() => {
    gameRef.current = game
  }, [game])

  // Coach (LLM) presentation of the opening. Asked automatically when the screen opens with a LLM
  // configured, or right after one is configured in the settings dialog.
  const requestIntro = (config: LLMConfig | null = llmConfig) => {
    setIntro({ status: 'loading' })
    fetchCoachOpeningIntro(opening.name, color, referenceFen, config)
      .then(text => setIntro({ status: 'done', text }))
      .catch(err => setIntro({ status: 'error', message: err instanceof Error ? err.message : String(err) }))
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

  const theoryUcis = ucisOf(path)
  const selectedUcis = selectedPly !== null && selectedPly < theoryUcis.length ? theoryUcis.slice(0, selectedPly + 1) : null
  const selectedKey = selectedUcis ? pathKey(selectedUcis) : null
  const explanation: CoachText = (selectedKey && explanations[selectedKey]) || { status: 'idle' }

  const requestExplanation = () => {
    if (!selectedUcis || !selectedKey) return
    const keyAsked = selectedKey
    setExplanations(prev => ({ ...prev, [keyAsked]: { status: 'loading' } }))
    fetchCoachTheoryMove(opening.name, color, selectedUcis, llmConfig)
      .then(text => setExplanations(prev => ({ ...prev, [keyAsked]: { status: 'done', text } })))
      .catch(err => setExplanations(prev => ({
        ...prev,
        [keyAsked]: { status: 'error', message: err instanceof Error ? err.message : String(err) }
      })))
  }

  const node = path[path.length - 1] as RepertoireNode | undefined
  const key = pathKey(ucisOf(path))
  const allLines = useMemo(() => (tree ? listLines(tree.tree) : []), [tree])
  const totalLines = allLines.length
  // SAN moves of the reference line: each line is labelled by the moves where it departs from it.
  const referenceSans = useMemo(() => {
    if (!tree) return []
    const reference = new Chess()
    try {
      reference.loadPgn(tree.reference_line)
    } catch {
      // Dataset lines are validated by the backend; label lines from the start otherwise.
    }
    return reference.history()
  }, [tree])
  // The per-line details stay hidden until the user expands them; the summary line is always visible.
  const [progressOpen, setProgressOpen] = useState(false)
  // Where the user was when opening the session summary, so they can go back there.
  const [phaseBeforeSummary, setPhaseBeforeSummary] = useState<Phase | null>(null)
  const reached = deepestOpening(path)
  const userTurn = Boolean(node && isUserTurn(node, color))
  const userToMoveInPlayout = (game.turn() === 'w') === (color === 'white')

  const startLine = (repeat: string[] | null) => {
    if (!tree) return
    playoutRunRef.current++
    setEngineThinking(false)
    setForcedLine(repeat)
    setGame(new Chess())
    setPath([tree.tree])
    setAttempts(0)
    setPending(null)
    setPendingEval(null)
    setDeviation(null)
    setPlayout(null)
    setSelectedPly(null)
    setPhase('drill')
  }

  // Plays a theoretical move (either side's) and detects the end of the line.
  const advance = (child: RepertoireNode) => {
    const next = cloneGame(game)
    next.move(child.san as string)
    const nextPath = [...path, child]
    setGame(next)
    setPath(nextPath)
    setAttempts(0)

    if (isLineEnd(child)) {
      const leaf = pathKey(ucisOf(nextPath))
      setCompleted(prev => new Set(prev).add(leaf))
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

  const storeAnalysis = (move: Move, analysis: MoveAnalysis) => {
    const ply = plyFromFen(move.before)
    playoutAnalysesRef.current.set(ply, { ...analysis, ply, san: move.san })
  }

  // Classifies one of the user's play-out moves without blocking the game.
  const analyseInBackground = (move: Move) => {
    const run = playoutRunRef.current
    const task = fetchMoveAnalysis(move.before, moveToUci(move))
      .then(analysis => {
        if (playoutRunRef.current === run) storeAnalysis(move, analysis)
      })
      .catch(err => console.error('Play-out analysis error:', err))
    pendingAnalysesRef.current.add(task)
    task.finally(() => pendingAnalysesRef.current.delete(task))
  }

  const finishPlayout = async (finalGame: Chess, stopped: boolean) => {
    const run = playoutRunRef.current
    finishedRunRef.current = run
    setEngineThinking(false)
    setPlayout(prev => prev && {
      ...prev,
      finished: true,
      result: outcomeOf(finalGame, stopped ? 'stopped' : finalGame.isGameOver() ? detectTermination(finalGame) : 'ended', color),
      statsLoading: true,
      statsMessage: null
    })

    await Promise.allSettled([...pendingAnalysesRef.current])
    if (playoutRunRef.current !== run) return

    const moves = [...playoutAnalysesRef.current.values()].sort((a, b) => a.ply - b.ply)
    if (moves.length === 0) {
      setPlayout(prev => prev && { ...prev, statsLoading: false, statsMessage: 'noMoves' })
      return
    }
    try {
      // Only the user's moves after theory are analysed, so the accuracy covers exactly those.
      const gameStats = await fetchGameStats({
        user_color: color,
        pgn: finalGame.pgn(),
        moves,
        total_user_moves: moves.length
      })
      if (playoutRunRef.current !== run) return
      setPlayout(prev => prev && { ...prev, stats: gameStats, statsLoading: false })
    } catch (err) {
      console.error('Play-out stats error:', err)
      if (playoutRunRef.current === run) {
        setPlayout(prev => prev && { ...prev, statsLoading: false, statsMessage: 'statsFailed' })
      }
    }
  }

  const requestEngineMove = async (fen: string) => {
    const run = playoutRunRef.current
    setEngineThinking(true)
    try {
      const { engine_move } = await fetchEngineMove(fen)
      // Dropped when the play-out was abandoned or ended ("Encerrar partida") while the engine thought.
      if (playoutRunRef.current !== run || finishedRunRef.current === run) return
      const next = cloneGame(gameRef.current)
      next.move({
        from: engine_move.slice(0, 2) as Square,
        to: engine_move.slice(2, 4) as Square,
        promotion: (engine_move[4] || 'q') as 'q' | 'r' | 'b' | 'n'
      })
      setGame(next)
      setEngineThinking(false)
      if (next.isGameOver()) finishPlayout(next, false)
    } catch (err) {
      console.error('Engine move error:', err)
      if (playoutRunRef.current === run) {
        setEngineThinking(false)
        setPlayout(prev => prev && { ...prev, statsMessage: 'engineFailed' })
      }
    }
  }

  // Starts the game against Stockfish from `fromGame`; the engine moves first when it is its turn.
  const enterPlayout = (fromGame: Chess, theoryPlies: number) => {
    playoutRunRef.current++
    playoutAnalysesRef.current = new Map()
    setPlayout({ theoryPlies, finished: false, result: null, stats: null, statsLoading: false, statsMessage: null })
    setPhase('playout')
    if (fromGame.isGameOver()) {
      finishPlayout(fromGame, false)
    } else if ((fromGame.turn() === 'w') !== (color === 'white')) {
      requestEngineMove(fromGame.fen())
    }
  }

  // --- drill input ---

  const onDrop = (from: Square, to: Square): boolean => {
    if (phase === 'playout') return onPlayoutDrop(from, to)
    if (phase !== 'drill' || !node || pending || !userTurn || isLineEnd(node)) return false

    const next = cloneGame(game)
    let move: Move
    try {
      move = next.move({ from, to, promotion: 'q' })
    } catch {
      return false // illegal
    }

    const verdict = classifyUserMove(node, moveToUci(move))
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
    fetchMoveAnalysis(game.fen(), moveToUci(move))
      .then(analysis => {
        if (evalRequestRef.current === id) setPendingEval({ status: 'done', analysis })
      })
      .catch(err => {
        console.error('Off-book evaluation error:', err)
        if (evalRequestRef.current === id) setPendingEval({ status: 'error' })
      })
    return true
  }

  const onPlayoutDrop = (from: Square, to: Square): boolean => {
    if (!playout || playout.finished || engineThinking || !userToMoveInPlayout) return false
    const next = cloneGame(game)
    let move: Move
    try {
      move = next.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    setGame(next)
    analyseInBackground(move)
    if (next.isGameOver()) finishPlayout(next, false)
    else requestEngineMove(next.fen())
    return true
  }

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
    gameRef.current = pending.game
    const theoryPlies = path.length - 1
    const doneEval = pendingEval?.status === 'done' ? pendingEval.analysis : null
    setPending(null)
    setPendingEval(null)
    enterPlayout(pending.game, theoryPlies)
    // The deviating move is the first play-out move: reuse its evaluation when it already arrived.
    if (doneEval) storeAnalysis(pending.move, doneEval)
    else analyseInBackground(pending.move)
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
    phase === 'drill' && node && userTurn && !pending && attempts > 0
      ? forcedUserMove ?? hintMove(node, key, completed)
      : null
  const hintFrom = hint?.uci?.slice(0, 2)
  const squareStyles: Record<string, CSSProperties> =
    hint && hintFrom ? { [hintFrom]: { boxShadow: 'inset 0 0 0 4px #e8c887', background: '#e8c88740' } } : {}
  const arrows: Arrow[] =
    hint?.uci && attempts >= 2 ? [{ startSquare: hint.uci.slice(0, 2), endSquare: hint.uci.slice(2, 4), color: '#e8c887' }] : []

  const shownGame = pending ? pending.game : game

  // --- moves the coach cites in PGN: links that show their position ---

  // Where a cited sequence is looked for: the line on the board, the reference line, then every theory line.
  const theoryLineSans = useMemo(() => allLines.map(line => line.sans), [allLines])
  const pgnLines = useMemo(
    () => [shownGame.history(), referenceSans, ...theoryLineSans],
    [shownGame, referenceSans, theoryLineSans]
  )
  const pgnPlayable = (startPly: number, sans: string[]) => resolvePgnOnLines(pgnLines, startPly, sans)?.moves.length ?? 0

  const introFen = phase === 'intro' && tree ? referenceFen : null
  const boardBasis = `${phase}|${introFen ?? shownGame.fen()}`
  const shownPreview = preview && preview.basis === boardBasis ? preview : null

  const showPgnMove = (move: PgnMoveRef) => {
    const line = resolvePgnOnLines(pgnLines, move.startPly, move.sans)
    if (!line || move.index >= line.moves.length) return
    const played = line.moves.slice(0, move.index + 1)
    const last = played[played.length - 1]
    setPreview({
      fen: last.after,
      from: last.from,
      to: last.to,
      label: formatMoves(played.map(m => m.san), move.startPly),
      basis: boardBasis
    })
  }
  const linesSeen = allLines.filter(line => completed.has(line.key)).length
  const percent = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0)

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
  const canDrag =
    (phase === 'drill' && userTurn && !pending) ||
    (phase === 'playout' && !!playout && !playout.finished && !engineThinking && userToMoveInPlayout)

  // Move list of the current game, two plies per row; moves after theory are highlighted.
  const theoryPlies = playout?.theoryPlies ?? null
  // Theory moves (those of the current path) can be selected to ask "why this move?".
  type MoveEntry = { san: string; ply: number; offBook: boolean; theory: boolean }
  const rows: { number: number; white?: MoveEntry; black?: MoveEntry }[] = []
  const shownHistory = shownGame.history()
  shownHistory.forEach((san, ply) => {
    const entry = {
      san,
      ply,
      offBook: theoryPlies !== null ? ply >= theoryPlies : pending !== null && ply === shownHistory.length - 1,
      theory: ply < theoryUcis.length
    }
    if (ply % 2 === 0) rows.push({ number: ply / 2 + 1, white: entry })
    else rows[rows.length - 1].black = entry
  })

  const moveButton = (entry?: MoveEntry) => {
    if (!entry) return <button disabled />
    const classes = [entry.offBook && 'offbook-move', selectedPly === entry.ply && 'selected-move'].filter(Boolean).join(' ')
    return (
      <button
        disabled={!entry.theory}
        className={classes || undefined}
        onClick={() => setSelectedPly(entry.ply)}
        title={entry.theory ? t('repertoire.askWhy') : undefined}
      >
        <b>{entry.san}</b>
      </button>
    )
  }

  const selectedSan = selectedPly !== null && selectedPly < shownHistory.length ? shownHistory[selectedPly] : null
  const selectedIsUsers = selectedPly !== null && (selectedPly % 2 === 0) === (color === 'white')

  const coachError = (message: string, onRetry: () => void) => (
    <div className="report-error">
      <p>⚠️ {message}</p>
      <div>
        <button className="outline-btn" onClick={() => setLlmSettingsOpen(true)}>{t('llm.title')}</button>
        <button className="outline-btn" onClick={onRetry}>{t('repertoire.tryAgain')}</button>
      </div>
    </div>
  )

  const whyPanel = tree && phase !== 'intro' && (
    <div className="move-coach">
      <span className="eyebrow small">{t('repertoire.why.eyebrow')}</span>
      {selectedSan === null ? (
        <p className="move-coach-target">{t('repertoire.why.pick')}</p>
      ) : (
        <>
          <p className="move-coach-target">
            <Trans
              i18nKey="repertoire.why.selected"
              values={{ move: `${moveNumberLabel(selectedPly as number)} ${selectedSan}`, who: t(selectedIsUsers ? 'game.byUser' : 'game.byOpponent') }}
              components={{ b: <b /> }}
            />
          </p>
          {explanation.status !== 'done' && (
            <button
              className="outline-btn move-coach-btn"
              onClick={requestExplanation}
              disabled={explanation.status === 'loading'}
            >
              {t(explanation.status === 'loading' ? 'repertoire.why.thinking' : 'repertoire.why.ask')}
            </button>
          )}
          {explanation.status === 'error' && coachError(explanation.message, requestExplanation)}
          {explanation.status === 'done' && (
            <div className="message markdown-body"><CoachMarkdown text={explanation.text} playable={pgnPlayable} onPlayMove={showPgnMove} /></div>
          )}
        </>
      )}
    </div>
  )

  const errorsList = Object.values(stats.errors).sort((a, b) => b.count - a.count).slice(0, MAX_LISTED_ERRORS)
  const firstTryRate = stats.userMoves > 0 ? Math.round((stats.firstTry / stats.userMoves) * 100) : null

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
          {playout.statsMessage && <div className="report-error"><p>⚠️ {t(`repertoire.playout.${playout.statsMessage}`)}</p></div>}
          <div className="repertoire-actions">
            <button className="outline-btn full" onClick={() => finishPlayout(gameRef.current, true)}>{t('repertoire.playout.end')}</button>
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
              <div className="report-accuracy">
                <span>{t('repertoire.playout.accuracy')}</span>
                <b>{playout.stats.accuracy !== null ? `${playout.stats.accuracy}%` : '—'}</b>
                <small>{t('repertoire.playout.analysed', { count: playout.stats.analysed_moves })}</small>
              </div>
              <div className="report-counts">
                {CLASSIFICATIONS.map(classification => (
                  <div key={classification.code}>
                    <span className={`tag ${classification.countClass}`}>{playout.stats?.classification_counts[classification.code] ?? 0}</span>
                    <span>{t(`classification.${classification.id}`)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="repertoire-actions">
            <button className="primary-action full" onClick={() => startLine(null)}>{t('repertoire.playout.backToLines')}</button>
            <button className="outline-btn full" onClick={openSummary}>{t('repertoire.playout.seeSummary')}</button>
          </div>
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
          <div className="moves">
            {rows.map(row => (
              <div className="move-row" key={row.number}>
                <span className="move-number">{String(row.number).padStart(2, '0')}</span>
                {moveButton(row.white)}
                {moveButton(row.black)}
              </div>
            ))}
          </div>
        </aside>

        <section className="center-stage">
          <div className="stage-head">
            <div>
              <span className="eyebrow small">
                {t('repertoire.stageEyebrow', { detail: phase === 'playout' ? t('repertoire.outOfTheory') : opening.eco })}
              </span>
              <h1>{stageTitle}</h1>
            </div>
          </div>

          <div className="board-wrap">
            <div className="chessboard-container">
              <Chessboard
                options={{
                  position: shownPreview?.fen ?? introFen ?? shownGame.fen(),
                  boardOrientation: color,
                  allowDragging: canDrag && !shownPreview,
                  squareStyles: shownPreview
                    ? { [shownPreview.from]: PREVIEW_MOVE_STYLE, [shownPreview.to]: PREVIEW_MOVE_STYLE }
                    : squareStyles,
                  arrows: shownPreview ? [] : arrows,
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    Boolean(targetSquare) && onDrop(sourceSquare as Square, targetSquare as Square)
                }}
              />
            </div>
          </div>

          {shownPreview && (
            <div className="repertoire-continue">
              <p><Trans i18nKey="repertoire.preview.position" values={{ moves: shownPreview.label }} components={{ b: <b /> }} /></p>
              <div>
                <button className="outline-btn" onClick={() => setPreview(null)}>
                  {t(phase === 'intro' ? 'repertoire.preview.backToReference' : 'repertoire.preview.backToTraining')}
                </button>
              </div>
            </div>
          )}

          {phase === 'line-complete' && !shownPreview && (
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
                  side: t(color === 'white' ? 'common.white' : 'common.black').toLocaleLowerCase(),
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
                {!coach.source && intro.status === 'idle' && (
                  <>
                    <p className="message">{t('repertoire.intro.setUpLLM')}</p>
                    <button className="outline-btn full" onClick={() => setLlmSettingsOpen(true)}>{t('llm.title')}</button>
                  </>
                )}
                {coach.source && intro.status === 'idle' && (
                  <button className="outline-btn full" onClick={() => requestIntro()}>{t('repertoire.intro.present')}</button>
                )}
                {intro.status === 'loading' && (
                  <p className="message system">{t('repertoire.intro.preparing')}</p>
                )}
                {intro.status === 'error' && coachError(intro.message, () => requestIntro())}
                {intro.status === 'done' && (
                  <div className="message markdown-body"><CoachMarkdown text={intro.text} playable={pgnPlayable} onPlayMove={showPgnMove} /></div>
                )}
                <div className="repertoire-actions">
                  <button className="primary-action full" onClick={() => setPhase('drill')} disabled={!tree}>
                    {t(intro.status === 'done' ? 'repertoire.intro.start' : 'repertoire.intro.skip')}
                  </button>
                </div>
              </div>
            )}

            {phase === 'drill' && intro.status === 'done' && (
              <details className="repertoire-intro">
                <summary>{t('repertoire.intro.collapsed')}</summary>
                <div className="message markdown-body"><CoachMarkdown text={intro.text} playable={pgnPlayable} onPlayMove={showPgnMove} /></div>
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
              </div>
            )}

            {phase === 'playout' && playoutPanel}

            {phase === 'summary' && (
              <div className="repertoire-coach">
                <span className="eyebrow small">{t('repertoire.summary.eyebrow')}</span>
                <div className="report-accuracy">
                  <span>{t('repertoire.summary.firstTry')}</span>
                  <b>{firstTryRate !== null ? `${firstTryRate}%` : '—'}</b>
                  <small>
                    {t('repertoire.summary.details', {
                      firstTry: stats.firstTry,
                      moves: stats.userMoves,
                      completed: stats.linesCompleted,
                      seen: linesSeen,
                      total: totalLines
                    })}
                  </small>
                </div>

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
            if (phase === 'intro' && (config || coach.profileSaved) && intro.status !== 'done' && intro.status !== 'loading') {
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
