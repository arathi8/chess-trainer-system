// /api/users/me/analyses: what was worked out on a game the user analysed (Stockfish's analysis of each move, the
// report's stats, the coach's texts), saved so the game opens again as it was. Mirrors backend/app/schemas.py.
import type { Language } from '../i18n'
import { apiRequest } from './client'
import type { GameStats } from './report'
import type { Color, MoveAnalysis } from './types'

// own: a game of the user's history (ref: its id); famous: a famous game (ref: its id); imported: a loaded PGN.
export type AnalysisSource = 'own' | 'imported' | 'famous'

// The game an analysis is about, from the user's point of view.
export interface AnalysisTarget {
  source: AnalysisSource
  ref?: string
  pgn?: string
  user_color: Color
  study: boolean
}

// A move of the game or of a variation explored on it: the UCI moves from the start, space-separated.
export interface SavedMoveAnalysis {
  path: string
  analysis: MoveAnalysis
}

// What /api/coach/report needs besides the stats.
export interface SavedReportContext {
  result: string
  termination: string
  lenient_plies: number[]
  imported: boolean
}

export type CoachTextKind = 'report' | 'move' | 'position'

export interface SavedCoachText {
  kind: CoachTextKind
  // The move's path; '' for the report.
  target: string
  language: Language
  text: string
}

export interface AnalysisSummary {
  id: number
  source: AnalysisSource
  ref: string
  game_id: number | null
  user_color: Color
  study: boolean
  pgn: string
  created_at: string
  updated_at: string
  event: string | null
  white: string | null
  black: string | null
  result: string | null
  // A famous game's name.
  name: string | null
  analysed_moves: number
  has_stats: boolean
  has_report: boolean
}

export interface SavedAnalysis extends AnalysisSummary {
  moves: SavedMoveAnalysis[]
  stats: GameStats | null
  opponent_stats: GameStats | null
  report_context: SavedReportContext | null
  texts: SavedCoachText[]
}

const BASE = '/users/me/analyses'

// The analysis of a game, with everything saved on it; created empty the first time.
export const openAnalysis = (target: AnalysisTarget) =>
  apiRequest<SavedAnalysis>(BASE, { method: 'POST', body: target })

export const fetchAnalyses = (sources: AnalysisSource[] = []) =>
  apiRequest<AnalysisSummary[]>(`${BASE}?${sources.map(source => `source=${source}`).join('&')}`)

// Stockfish's results: the moves are merged with those saved; stats left out keep the saved ones.
export const saveAnalysisEngine = (
  id: number,
  data: {
    moves: SavedMoveAnalysis[]
    stats?: GameStats | null
    opponent_stats?: GameStats | null
    report_context?: SavedReportContext | null
  }
) => apiRequest<void>(`${BASE}/${id}/engine`, { method: 'PUT', body: data })

export const saveAnalysisText = (id: number, text: SavedCoachText) =>
  apiRequest<void>(`${BASE}/${id}/texts`, { method: 'PUT', body: text })

export const deleteAnalysis = (id: number) => apiRequest<void>(`${BASE}/${id}`, { method: 'DELETE' })
