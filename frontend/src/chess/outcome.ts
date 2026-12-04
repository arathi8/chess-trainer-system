import type { Chess } from 'chess.js'
import type { Color } from '../api/types'

// How a game ended, as codes: the report prompt receives the termination, and the interface translates the
// outcome (`outcome.<code>`) when it shows it, so a language change also changes a finished game's label.

export type Termination = 'checkmate' | 'stalemate' | 'threefold_repetition' | 'insufficient_material' | 'draw' | 'resignation'

export type Outcome =
  | 'checkmate_won'
  | 'checkmate_lost'
  | 'stalemate'
  | 'threefold_repetition'
  | 'insufficient_material'
  | 'draw'
  | 'resignation'
  // The user ended a game that was not over (the repertoire's play-out).
  | 'stopped'
  | 'ended'
  | 'imported_white'
  | 'imported_black'
  | 'imported_draw'
  | 'imported'

// Why a game that is over ended.
export function detectTermination(game: Chess): Termination {
  if (game.isCheckmate()) return 'checkmate'
  if (game.isStalemate()) return 'stalemate'
  if (game.isThreefoldRepetition()) return 'threefold_repetition'
  if (game.isInsufficientMaterial()) return 'insufficient_material'
  return 'draw'
}

// The result in PGN notation of a game against the engine.
export function pgnResult(game: Chess, termination: Termination, userColor: Color): '1-0' | '0-1' | '1/2-1/2' {
  if (termination === 'resignation') return userColor === 'white' ? '0-1' : '1-0'
  if (termination === 'checkmate') return game.turn() === 'w' ? '0-1' : '1-0'
  return '1/2-1/2'
}

// The outcome for the user: a checkmate is a win or a loss depending on the side they play.
export function outcomeOf(game: Chess, termination: Termination | 'stopped' | 'ended', userColor: Color): Outcome {
  if (termination === 'checkmate') {
    const userLost = (game.turn() === 'w') === (userColor === 'white')
    return userLost ? 'checkmate_lost' : 'checkmate_won'
  }
  return termination
}

// The side a game is studied from when it is not the user's: the winner's (White on a draw or an unknown result).
export const winnerSide = (result?: string): Color => (result === '0-1' ? 'black' : 'white')

// The outcome of an imported game, from its PGN Result header.
export function importedOutcome(result?: string): Outcome {
  if (result === '1-0') return 'imported_white'
  if (result === '0-1') return 'imported_black'
  if (result === '1/2-1/2') return 'imported_draw'
  return 'imported'
}
