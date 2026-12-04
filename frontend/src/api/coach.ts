// /api/coach: the only endpoints that call the LLM. They take Stockfish's results ready ("Stockfish
// decides, the LLM explains"), so the coach's questions about the engine are asked to /api/engine first.
import type { LLMConfig } from '../llmConfig'
import { apiGet, apiPost } from './client'
import { fetchMoveAnalysis, fetchPositionAnalysis } from './engine'
import type { GameStats } from './report'
import type { Color, MoveAnalysis } from './types'
import { Chess } from 'chess.js'

export interface LLMProviderOption {
  label: string
  model: string
  base_url: string
  requires_api_key: boolean
  uses_llm: boolean
}

// Served by the backend, which owns the available providers and their defaults.
export interface LLMProviderCatalog {
  default_provider: string
  providers: Record<string, LLMProviderOption>
}

export const fetchLLMProviders = () => apiGet<LLMProviderCatalog>('/coach/providers')

// The request's own LLM settings, or null to let the backend use the logged-in user's saved ones.
type CoachLLM = LLMConfig | null

const coachText = (path: string, body: object, llm: CoachLLM): Promise<string> =>
  apiPost<{ text: string }>(`/coach/${path}`, { ...body, ...llm }).then(data => data.text)

// The players of a game the user studies without having played it (a famous game, another player's game): the
// coach speaks of them by name (or colour, when the PGN has no name) instead of to the user as one of them.
export interface StudiedGame {
  white: string | null
  black: string | null
}

// A move of a game, from its analysis; `mover` says whose move it is (`study`: a game the user did not play).
export const fetchCoachMove = (move_analysis: MoveAnalysis, mover: 'user' | 'opponent', llm: CoachLLM, study?: StudiedGame) =>
  coachText('move', { move_analysis, mover, study }, llm)

// What /api/coach/report needs besides the LLM settings: the stats of /api/report/stats and the result.
export interface ReportContext {
  stats: GameStats
  result: string
  termination: string
  pgn: string
  lenient_plies: number[]
  imported: boolean
  // A game the user studies: the report is a neutral one on the game, from both sides' stats (the other side's in
  // opponent_stats).
  study?: StudiedGame
  opponent_stats?: GameStats
}

export const fetchCoachReport = (context: ReportContext, llm: CoachLLM) => coachText('report', context, llm)

// Without Stockfish's view (it failed), the coach still answers: its prompt says the evaluation is missing.
const orNull = <T>(analysis: Promise<T>): Promise<T | null> =>
  analysis.catch(err => {
    console.error('Engine analysis for the coach failed:', err)
    return null
  })

// The presentation of an opening; `referenceFen` is the position at the end of its reference line.
export async function fetchCoachOpeningIntro(name: string, color: Color, referenceFen: string, llm: CoachLLM) {
  const position_analysis = await orNull(fetchPositionAnalysis(referenceFen))
  return coachText('opening-intro', { name, color, position_analysis }, llm)
}

// Why theory plays a move; `moves`: UCI moves from the starting position up to and including that move.
export async function fetchCoachTheoryMove(name: string, color: Color, moves: string[], llm: CoachLLM) {
  const before = new Chess()
  moves.slice(0, -1).forEach(uci => before.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }))
  const move_analysis = await orNull(fetchMoveAnalysis(before.fen(), moves[moves.length - 1]))
  return coachText('theory-move', { name, color, moves, move_analysis }, llm)
}

// A position of a coached game, right after the opponent's `lastMove` (SAN): the coach comments its strategic
// concepts and never suggests a move. Only Stockfish's evaluation of the position reaches the coach.
export async function fetchCoachPosition(fen: string, color: Color, lastMove: string, llm: CoachLLM) {
  const position_analysis = await orNull(fetchPositionAnalysis(fen))
  return coachText('position', { fen, color, last_move: lastMove, position_analysis }, llm)
}

// A text the coach already wrote, translated into the interface's language (sent as Accept-Language).
export const fetchCoachTranslation = (text: string, llm: CoachLLM) => coachText('translate', { text }, llm)
