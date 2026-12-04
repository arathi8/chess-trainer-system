// /api/report: the deterministic part of the post-game report.
import { apiPost } from './client'
import type { AnalysedMove, Color } from './types'

export interface PhaseStats {
  moves: number
  accuracy: number
  inaccuracies: number
  mistakes: number
  blunders: number
}

export interface KeyMoment {
  ply: number
  move_number: string
  san: string
  fen: string
  classification: string
  win_percent_loss: number
  phase: string
  best_move: string
  eval_before: string
  eval_after: string
  tags: string[]
}

export interface OpeningInfo {
  eco: string
  name: string
  book_moves: string[]
  deviation: {
    move_number: string
    san: string
    by: 'user' | 'opponent'
    kind: 'left_theory' | 'end_of_theory'
    theory_moves: string[]
  } | null
}

export interface GameStats {
  analysed_moves: number
  total_user_moves: number
  accuracy: number | null
  classification_counts: Record<string, number>
  phases: Record<string, PhaseStats>
  key_moments: KeyMoment[]
  error_tags: Record<string, number>
  opening?: OpeningInfo | null
}

// Accuracy, classifications, phases, key moments and opening, from the analyses of the user's moves.
export const fetchGameStats = (payload: {
  user_color: Color
  pgn: string
  moves: AnalysedMove[]
  total_user_moves: number
}): Promise<GameStats> => apiPost<{ stats: GameStats }>('/report/stats', payload).then(data => data.stats)
