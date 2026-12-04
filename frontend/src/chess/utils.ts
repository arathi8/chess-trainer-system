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

// --- Material ---

// The usual piece values (pawn = 1), as chess sites count material.
const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 } as const
export type MaterialPiece = keyof typeof PIECE_VALUES
const MATERIAL_ORDER: MaterialPiece[] = ['p', 'n', 'b', 'r', 'q']

// What one side has on the board beyond the other: the extra pieces (as the other side's captured pieces are
// shown, lowest value first) and the points ahead (0 when not ahead).
export interface MaterialSide {
  pieces: MaterialPiece[]
  advantage: number
}

// Each side's material edge in a position. Read from the board, not from the captures, so traded pieces cancel
// out and a promoted pawn counts as the piece it became.
export function materialBalance(fen: string): Record<Color, MaterialSide> {
  const counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } }
  for (const char of fen.split(' ')[0]) {
    const piece = char.toLowerCase()
    if (piece in PIECE_VALUES) counts[char === piece ? 'b' : 'w'][piece as MaterialPiece] += 1
  }
  const white: MaterialSide = { pieces: [], advantage: 0 }
  const black: MaterialSide = { pieces: [], advantage: 0 }
  let score = 0
  for (const piece of MATERIAL_ORDER) {
    const diff = counts.w[piece] - counts.b[piece]
    score += diff * PIECE_VALUES[piece]
    const ahead = diff > 0 ? white : black
    for (let i = 0; i < Math.abs(diff); i++) ahead.pieces.push(piece)
  }
  white.advantage = Math.max(0, score)
  black.advantage = Math.max(0, -score)
  return { white, black }
}

// --- Evaluation bar ---

// An engine evaluation as the bar shows it: White's share of the bar (0-100, the Win% of the move
// classification), who is better and a short label ("0.4", "M3", "#" on a finished mate).
export interface EvaluationBar {
  white: number
  winner: Color | null
  label: string
}

// Same curve as engine_service.cp_to_win_percent, so the bar agrees with the classifications.
const WIN_PERCENT_K = 0.00368208
export const winPercent = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-WIN_PERCENT_K * cp)) - 1)

// Reads the engine's evaluation ("+0.35 pawns", "Mate in -3 moves": always from White's point of view) of the
// position `fen`; null when it is not in that format. "Mate in 0" is a finished mate: the side to move is mated.
export function evaluationBar(evaluation: string, fen: string): EvaluationBar | null {
  const mate = /^Mate in (-?\d+) moves?$/.exec(evaluation)
  if (mate) {
    const moves = Number(mate[1])
    const whiteWins = moves === 0 ? fen.split(' ')[1] === 'b' : moves > 0
    return { white: whiteWins ? 100 : 0, winner: whiteWins ? 'white' : 'black', label: moves === 0 ? '#' : `M${Math.abs(moves)}` }
  }
  const pawns = /^([+-]?\d+(?:\.\d+)?) pawns?$/.exec(evaluation)
  if (!pawns) return null
  const value = Number(pawns[1])
  return {
    white: winPercent(value * 100),
    winner: value > 0 ? 'white' : value < 0 ? 'black' : null,
    label: Math.abs(value).toFixed(1)
  }
}
