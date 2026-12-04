import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import type { MoveAnalysis } from './api/types'
import { moveNumberLabel, plyFromFen } from './chess/utils'

// Shared with the repertoire mode; re-exported for the move tree's users.
export { moveNumberLabel, plyFromFen }

export interface MoveNode {
  id: string
  parentId: string
  // 0-based half-move index: even = a White move.
  ply: number
  san: string
  uci: string
  from: string
  to: string
  fenBefore: string
  fen: string
  analysis?: MoveAnalysis
}

// The game as a tree of moves. children[id][0] continues the line `id` belongs to (the mainline,
// from the root); later children are variations branching off at that point.
export interface MoveTree {
  startFen: string
  nodes: Record<string, MoveNode>
  children: Record<string, string[]>
  nextId: number
}

// Id of the starting position, before any move.
export const ROOT = 'root'

export function createTree(startFen: string): MoveTree {
  return { startFen, nodes: {}, children: { [ROOT]: [] }, nextId: 1 }
}

export function moveUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`
}

// Adds `move` after `parentId`, or returns the existing child when that move was already played there.
// A `main` move becomes the main continuation (a move of the game being played, ahead of the lines the
// user opened from there); otherwise it is a variation unless it is the first move there.
export function addMove(tree: MoveTree, parentId: string, move: Move, main = false): { tree: MoveTree; id: string } {
  const uci = moveUci(move)
  const siblings = tree.children[parentId] ?? []
  const existing = siblings.find(id => tree.nodes[id].uci === uci)
  if (existing) {
    if (!main || siblings[0] === existing) return { tree, id: existing }
    const reordered = [existing, ...siblings.filter(id => id !== existing)]
    return { tree: { ...tree, children: { ...tree.children, [parentId]: reordered } }, id: existing }
  }

  const id = String(tree.nextId)
  const node: MoveNode = {
    id,
    parentId,
    ply: plyFromFen(move.before),
    san: move.san,
    uci,
    from: move.from,
    to: move.to,
    fenBefore: move.before,
    fen: move.after
  }
  return {
    id,
    tree: {
      ...tree,
      nodes: { ...tree.nodes, [id]: node },
      children: { ...tree.children, [parentId]: main ? [id, ...siblings] : [...siblings, id], [id]: [] },
      nextId: tree.nextId + 1
    }
  }
}

export function treeFromGame(game: Chess): MoveTree {
  const moves = game.history({ verbose: true })
  let tree = createTree(moves[0]?.before ?? game.fen())
  let parentId = ROOT
  for (const move of moves) {
    ;({ tree, id: parentId } = addMove(tree, parentId, move))
  }
  return tree
}

export function setAnalysis(tree: MoveTree, id: string, analysis: MoveAnalysis): MoveTree {
  const node = tree.nodes[id]
  if (!node) return tree
  return { ...tree, nodes: { ...tree.nodes, [id]: { ...node, analysis } } }
}

export function fenAt(tree: MoveTree, id: string): string {
  return id === ROOT ? tree.startFen : tree.nodes[id].fen
}

export function parentOf(tree: MoveTree, id: string): string | null {
  return id === ROOT ? null : tree.nodes[id].parentId
}

export function firstChild(tree: MoveTree, id: string): string | null {
  return tree.children[id]?.[0] ?? null
}

// Follows the main continuation from `id` to the end of its line.
export function lineEnd(tree: MoveTree, id: string): string {
  let current = id
  for (let next = firstChild(tree, current); next; next = firstChild(tree, current)) {
    current = next
  }
  return current
}

// The moves of the main continuation starting at `id` (inclusive).
export function lineFrom(tree: MoveTree, id: string): MoveNode[] {
  const line: MoveNode[] = []
  for (let current: string | null = id; current; current = firstChild(tree, current)) {
    line.push(tree.nodes[current])
  }
  return line
}

// The moves from the start to `id` (inclusive).
export function lineTo(tree: MoveTree, id: string): MoveNode[] {
  const line: MoveNode[] = []
  for (let current = id; current !== ROOT; current = tree.nodes[current].parentId) line.unshift(tree.nodes[current])
  return line
}

// Only the moves from the start to `id`: every line opened from them is dropped.
export function keepLine(tree: MoveTree, id: string): MoveTree {
  const line = lineTo(tree, id)
  const nodes: Record<string, MoveNode> = {}
  const children: Record<string, string[]> = { [ROOT]: line.length > 0 ? [line[0].id] : [] }
  line.forEach((node, i) => {
    nodes[node.id] = node
    children[node.id] = i + 1 < line.length ? [line[i + 1].id] : []
  })
  return { ...tree, nodes, children }
}

// A move's path: the UCI moves from the start to it, space-separated. Unlike its id, which depends on the order
// the moves were added, it names the same move whenever the game is opened, so saved analyses use it.
export const pathOf = (tree: MoveTree, id: string): string => lineTo(tree, id).map(node => node.uci).join(' ')

// The move at `path`, adding the moves missing along it (a variation explored when the game was analysed
// before) as variations. Null when one of them is not legal there (a path saved for another game).
export function nodeAtPath(tree: MoveTree, path: string): { tree: MoveTree; id: string } | null {
  let current = tree
  let id = ROOT
  for (const uci of path.split(' ')) {
    const existing = (current.children[id] ?? []).find(child => current.nodes[child].uci === uci)
    if (existing) {
      id = existing
      continue
    }
    let move: Move
    try {
      move = new Chess(fenAt(current, id)).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    } catch {
      return null
    }
    ;({ tree: current, id } = addMove(current, id, move))
  }
  return id === ROOT ? null : { tree: current, id }
}

export function mainline(tree: MoveTree): MoveNode[] {
  const first = firstChild(tree, ROOT)
  return first ? lineFrom(tree, first) : []
}

// The variations branching off where `node` was played: its siblings, listed after the main
// continuation. Empty when `node` is itself a variation (its siblings are listed with the main move).
export function variationsAt(tree: MoveTree, node: MoveNode): MoveNode[] {
  const [main, ...alternatives] = tree.children[node.parentId]
  return main === node.id ? alternatives.map(id => tree.nodes[id]) : []
}

export type Navigation = 'first' | 'previous' | 'next' | 'last'

// Where each navigation control leads from `id`. "last" ends the current line, so in a variation
// it stays in the variation; on the mainline it is the latest move.
export function navigate(tree: MoveTree, id: string, action: Navigation): string {
  switch (action) {
    case 'first':
      return ROOT
    case 'previous':
      return parentOf(tree, id) ?? id
    case 'next':
      return firstChild(tree, id) ?? id
    case 'last':
      return lineEnd(tree, id)
  }
}

// Stockfish's evaluation of the position at `id` (the starting position at the root), as the engine writes it:
// from the analysis of the move that led there or, without one, of a move played from there (its "before" is the
// same position). null when the engine has not looked at the position.
export function evaluationAt(tree: MoveTree, id: string): string | null {
  const analysis = id === ROOT ? undefined : tree.nodes[id]?.analysis
  if (analysis) return analysis.after_move_analysis.evaluation
  for (const childId of tree.children[id] ?? []) {
    const childAnalysis = tree.nodes[childId].analysis
    if (childAnalysis) return childAnalysis.before_move_analysis.evaluation
  }
  return null
}
