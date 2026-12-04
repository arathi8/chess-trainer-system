import { Chess } from 'chess.js'
import type { Move } from 'chess.js'
import type { RepertoireNode } from '../api/repertoire'
import { ROOT, lineTo, moveUci, plyFromFen } from '../moveTree'
import type { MoveNode, MoveTree } from '../moveTree'

// The repertoire's theory as a tree of moves, where the lines the coach cites are looked for when the
// board's tree does not have their starting position. Built in place: the theory of a whole family has
// thousands of moves, and addMove copies the tree on each one.
export function theoryMoveTree(root: RepertoireNode): MoveTree {
  const game = new Chess()
  const tree: MoveTree = { startFen: game.fen(), nodes: {}, children: { [ROOT]: [] }, nextId: 1 }
  const walk = (theory: RepertoireNode, parentId: string) => {
    for (const child of theory.children) {
      const move = game.move(child.san as string)
      const id = String(tree.nextId++)
      const node: MoveNode = {
        id,
        parentId,
        ply: plyFromFen(move.before),
        san: move.san,
        uci: moveUci(move),
        from: move.from,
        to: move.to,
        fenBefore: move.before,
        fen: move.after
      }
      tree.nodes[id] = node
      tree.children[parentId].push(id)
      tree.children[id] = []
      walk(child, id)
      game.undo()
    }
  }
  walk(root, ROOT)
  return tree
}

// The theory node each move of `tree` reaches, for the moves that follow theory from the start; a move
// missing from the map is out of theory. `tree` starts from the initial position, as the repertoire does.
export function theoryNodes(tree: MoveTree, root: RepertoireNode): Map<string, RepertoireNode> {
  const found = new Map<string, RepertoireNode>([[ROOT, root]])
  const walk = (id: string) => {
    const theory = found.get(id) as RepertoireNode
    for (const childId of tree.children[id] ?? []) {
      const child = theory.children.find(c => c.uci === tree.nodes[childId].uci)
      if (!child) continue
      found.set(childId, child)
      walk(childId)
    }
  }
  walk(ROOT)
  return found
}

// The moves from the start to `id`, to play them again in another tree.
export function movesTo(tree: MoveTree, id: string): Move[] {
  const game = new Chess(tree.startFen)
  return lineTo(tree, id).map(node => game.move(node.san))
}
