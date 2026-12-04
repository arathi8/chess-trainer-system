import { Chess } from 'chess.js'
import type { Color } from './api/types'

// The Event header of each kind of game against Stockfish; the backend reads it back to tell them apart.
export const GAME_EVENTS = {
  training: 'Chess Trainer',
  coached: 'Chess Trainer: coached',
  assessment: 'Chess Trainer: assessment',
  repertoire: 'Chess Trainer: repertoire'
} as const

export type GameKind = keyof typeof GAME_EVENTS

// A finished game against Stockfish, as it goes to the history of the signed-in user: a training game, a
// coached game, an assessment, or a repertoire play-out (which also names the opening studied).
export interface FinishedGame {
  pgn: string
  // In PGN notation: '1-0', '0-1', '1/2-1/2', or '*' for a play-out the user ended before it was over.
  result: string
  userColor: Color
  // Training when omitted; a play-out is told by its opening.
  kind?: GameKind
  opening?: { eco: string; name: string }
}

const today = () => {
  const date = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}

// The game's PGN with the headers the history shows (event, date, players, result, opening).
export function historyPgn(game: FinishedGame, username: string): string {
  const record = new Chess()
  record.loadPgn(game.pgn)
  record.setHeader('Event', GAME_EVENTS[game.opening ? 'repertoire' : game.kind ?? 'training'])
  record.setHeader('Date', today())
  record.setHeader('White', game.userColor === 'white' ? username : 'Stockfish')
  record.setHeader('Black', game.userColor === 'black' ? username : 'Stockfish')
  record.setHeader('Result', game.result)
  if (game.opening) {
    record.setHeader('Opening', game.opening.name)
    record.setHeader('ECO', game.opening.eco)
  }
  return record.pgn()
}
