import { Chess } from 'chess.js'
import type { Color } from '../api/types'

// Half-move index of the side to move in a FEN: 0 = White's first move.
export const plyFromFen = (fen: string): number => {
  const [, turn, , , , fullmove] = fen.split(' ')
  return (Number(fullmove) - 1) * 2 + (turn === 'b' ? 1 : 0)
}

// Whether the move at `ply` (0-based half-move: even = White's) is played by `color`.
export const isPlyOf = (ply: number, color: Color): boolean => (ply % 2 === 0) === (color === 'white')

// A PGN line from the openings dataset, played out. The backend validates the dataset's lines; one that does
// not load leaves the starting position.
export function gameFromPgn(pgn: string): Chess {
  const game = new Chess()
  try {
    game.loadPgn(pgn)
  } catch {
    // Keep the starting position.
  }
  return game
}

// `done` out of `total`, as a whole percentage (0 when there is nothing to count).
export const percent = (done: number, total: number): number => (total > 0 ? Math.round((done / total) * 100) : 0)

// Copies a game with its move history (new Chess(fen) would keep only the position, so the
// final PGN would lose the opening moves and start from a FEN).
export function cloneGame(game: Chess): Chess {
  const copy = new Chess()
  copy.loadPgn(game.pgn())
  return copy
}

// '12.' for White's move at ply 22, '12...' for Black's at ply 23 (0-based ply of the move).
export const moveNumberLabel = (ply: number): string => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '...'}`

// ['Be3', 'e5', 'Nb3'] from ply 10 -> '6. Be3 e5 7. Nb3'; a line starting on Black's move gets '6... '.
export function formatMoves(sans: string[], firstPly = 0): string {
  return sans
    .map((san, i) => {
      const ply = firstPly + i
      if (ply % 2 === 0) return `${ply / 2 + 1}. ${san}`
      return i === 0 ? `${moveNumberLabel(ply)} ${san}` : san
    })
    .join(' ')
}
