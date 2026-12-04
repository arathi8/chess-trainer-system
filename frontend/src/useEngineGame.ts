import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import type { Move, Square } from 'chess.js'
import { fetchEngineMove, fetchMoveAnalysis } from './api/engine'
import type { Color, MoveAnalysis } from './api/types'
import { cloneGame, isPlyOf } from './chess/utils'
import { ROOT, addMove, lineEnd, plyFromFen, setAnalysis, treeFromGame } from './moveTree'
import type { MoveTree } from './moveTree'

interface EngineGameOptions {
  initialGame?: Chess
  userColor: Color
  // Which moves are classified in the background as they are played: both sides (the training game, whose
  // report and history use them) or only the user's (the repertoire's play-out, which only rates those).
  analyse: 'both' | 'user'
  // Called when a move ends the game.
  onGameOver?: (game: Chess) => void
  // Called after each engine move, with its node in the tree and the position it led to.
  onEngineMove?: (nodeId: string, game: Chess) => void
}

// A game against Stockfish, shared by the training game and the repertoire's play-out: the position and its
// tree of moves, the user's moves and the engine's replies, and the analyses that run in the background
// while the game goes on, which the end of the game waits for.
export function useEngineGame({ initialGame, userColor, analyse: analysePolicy, onGameOver, onEngineMove }: EngineGameOptions) {
  const [game, setGame] = useState(() => initialGame ?? new Chess())
  // Async work (engine replies, analyses, the end of the game) reads the latest game and tree from refs.
  const gameRef = useRef(game)
  const [tree, setTree] = useState<MoveTree>(() => treeFromGame(initialGame ?? new Chess()))
  const treeRef = useRef(tree)
  // The latest move of the game: the end of the main line, unless the user opened lines from there.
  const [tipId, setTipId] = useState(() => lineEnd(tree, ROOT))
  const tipRef = useRef(tipId)
  const [engineThinking, setEngineThinking] = useState(false)
  const [engineFailed, setEngineFailed] = useState(false)
  // The moves Stockfish is analysing right now: a move without analysis outside it was not worked out (or failed).
  const [analysingIds, setAnalysingIds] = useState<ReadonlySet<string>>(() => new Set())

  // Bumped when a game starts: replies and analyses of an earlier game are dropped.
  const runRef = useRef(0)
  // Set when the game ends: a reply still on its way is dropped, analyses are still kept.
  const stoppedRef = useRef(false)
  const pendingRef = useRef(new Set<Promise<boolean>>())
  // Plies of the user's moves the engine deliberately did not punish (training leniency).
  const lenientPliesRef = useRef<number[]>([])
  const onGameOverRef = useRef(onGameOver)
  const onEngineMoveRef = useRef(onEngineMove)
  useLayoutEffect(() => {
    onGameOverRef.current = onGameOver
    onEngineMoveRef.current = onEngineMove
  })

  const updateTree = useCallback((update: (current: MoveTree) => MoveTree) => {
    treeRef.current = update(treeRef.current)
    setTree(treeRef.current)
  }, [])

  const setPosition = (next: Chess) => {
    gameRef.current = next
    setGame(next)
  }

  const isUserPly = (ply: number) => isPlyOf(ply, userColor)

  // Classifies one move; the returned promise (whether it worked) is also tracked, so the end of the game can
  // wait for it.
  const analyse = useCallback(
    (nodeId: string): Promise<boolean> => {
      const run = runRef.current
      const node = treeRef.current.nodes[nodeId]
      setAnalysingIds(prev => new Set(prev).add(nodeId))
      const task = fetchMoveAnalysis(node.fenBefore, node.uci)
        .then(analysis => {
          if (runRef.current !== run) return false
          updateTree(current => setAnalysis(current, nodeId, analysis))
          return true
        })
        .catch(err => {
          console.error('Move analysis error:', err)
          return false
        })
      pendingRef.current.add(task)
      void task.finally(() => {
        pendingRef.current.delete(task)
        setAnalysingIds(prev => {
          const next = new Set(prev)
          next.delete(nodeId)
          return next
        })
      })
      return task
    },
    [updateTree]
  )

  // Keeps an analysis already at hand (e.g. the one shown when the user left theory).
  const setMoveAnalysis = (nodeId: string, analysis: MoveAnalysis) =>
    updateTree(current => setAnalysis(current, nodeId, analysis))

  const setTip = (id: string) => {
    tipRef.current = id
    setTipId(id)
  }

  // Appends a move to the game, as the main line, and classifies it if the policy says so.
  const appendMove = (move: Move): string => {
    const tip = tipRef.current
    let id = tip
    updateTree(current => {
      const added = addMove(current, tip, move, true)
      id = added.id
      return added.tree
    })
    setTip(id)
    if (analysePolicy === 'both' || isUserPly(plyFromFen(move.before))) void analyse(id)
    return id
  }

  const requestEngineMove = async () => {
    const run = runRef.current
    const fen = gameRef.current.fen()
    setEngineThinking(true)
    setEngineFailed(false)
    try {
      // Training mode: varied replies, lenient on early mistakes (see engine_service).
      const { engine_move, grace_applied } = await fetchEngineMove(fen)
      if (runRef.current !== run || stoppedRef.current) return
      if (grace_applied) lenientPliesRef.current.push(plyFromFen(fen) - 1)

      const next = cloneGame(gameRef.current)
      const move = next.move({
        from: engine_move.slice(0, 2) as Square,
        to: engine_move.slice(2, 4) as Square,
        promotion: (engine_move[4] || 'q') as 'q' | 'r' | 'b' | 'n'
      })
      setPosition(next)
      const id = appendMove(move)
      onEngineMoveRef.current?.(id, next)
      if (next.isGameOver()) onGameOverRef.current?.(next)
    } catch (err) {
      console.error('Engine move error:', err)
      if (runRef.current === run) setEngineFailed(true)
    } finally {
      if (runRef.current === run) setEngineThinking(false)
    }
  }

  // Starts a game from `from` (its moves become the tree); the engine moves first when it is its turn.
  const start = (from: Chess) => {
    runRef.current++
    stoppedRef.current = false
    pendingRef.current = new Set()
    lenientPliesRef.current = []
    setPosition(from)
    treeRef.current = treeFromGame(from)
    setTree(treeRef.current)
    setTip(lineEnd(treeRef.current, ROOT))
    setEngineThinking(false)
    setEngineFailed(false)
    const engineToMove = (from.turn() === 'w') !== (userColor === 'white')
    if (!from.isGameOver() && engineToMove) void requestEngineMove()
  }

  // The user's move from the current position; the engine replies. Returns whether it was played.
  const playUserMove = (from: Square, to: Square): boolean => {
    const current = gameRef.current
    const userToMove = (current.turn() === 'w') === (userColor === 'white')
    if (stoppedRef.current || engineThinking || current.isGameOver() || !userToMove) return false

    const next = cloneGame(current)
    let move: Move
    try {
      move = next.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    setPosition(next)
    appendMove(move)
    if (next.isGameOver()) onGameOverRef.current?.(next)
    else void requestEngineMove()
    return true
  }

  // Ends the game: a reply still on its way is dropped.
  const stop = () => {
    stoppedRef.current = true
    setEngineThinking(false)
  }

  const waitForAnalyses = () => Promise.allSettled([...pendingRef.current])

  // For work that outlives a render: tells later whether the same game is still on (no new start since).
  const runToken = () => {
    const run = runRef.current
    return () => runRef.current === run
  }

  return {
    game,
    gameRef,
    tree,
    treeRef,
    tipId,
    tipRef,
    updateTree,
    engineThinking,
    engineFailed,
    analysingIds,
    lenientPlies: lenientPliesRef,
    start,
    stop,
    playUserMove,
    analyse,
    setMoveAnalysis,
    waitForAnalyses,
    runToken
  }
}
