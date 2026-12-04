import { Chess } from 'chess.js'
import type { StudiedGame } from './api/coach'
import type { Color } from './api/types'

// The Event header of each kind of game against Stockfish; the backend reads it back to tell them apart.
export const GAME_EVENTS = {
  training: 'Chess Trainer',
  coached: 'Chess Trainer: coached',
  assessment: 'Chess Trainer: assessment',
  repertoire: 'Chess Trainer: repertoire'
} as const

export type GameKind = keyof typeof GAME_EVENTS

// The engine's name in the history's PGN headers.
const ENGINE_PLAYER = 'Stockfish'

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
  record.setHeader('White', game.userColor === 'white' ? username : ENGINE_PLAYER)
  record.setHeader('Black', game.userColor === 'black' ? username : ENGINE_PLAYER)
  record.setHeader('Result', game.result)
  if (game.opening) {
    record.setHeader('Opening', game.opening.name)
    record.setHeader('ECO', game.opening.eco)
  }
  return record.pgn()
}

const samePlayer = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase()

// The side the user played in a game's PGN, when it can be told from its headers: the one with the signed-in
// user's name or, in a game of this platform (its Event, as historyPgn writes it), the one that is not Stockfish.
// Null when neither tells (or both sides match): the user is then asked, and may say it is not their game.
export function recognisedSide(headers: Record<string, string | undefined>, username?: string | null): Color | null {
  const { White: white, Black: black, Event: event } = headers
  if (username) {
    const side = samePlayer(white, username) ? 'white' : samePlayer(black, username) ? 'black' : null
    if (side && !(samePlayer(white, username) && samePlayer(black, username))) return side
  }
  const ours = Object.values(GAME_EVENTS).some(name => event === name)
  if (ours && (white === ENGINE_PLAYER) !== (black === ENGINE_PLAYER)) return white === ENGINE_PLAYER ? 'black' : 'white'
  return null
}

// A player's name in the PGN headers; null for a missing one or the "?" placeholder.
const playerName = (name: string | undefined): string | null => (name && name.trim() && name.trim() !== '?' ? name.trim() : null)

// The players of a loaded game, from its headers.
export const importedPlayers = (game: Chess): StudiedGame => {
  const headers = game.getHeaders()
  return { white: playerName(headers.White), black: playerName(headers.Black) }
}
