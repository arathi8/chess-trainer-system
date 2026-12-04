// Shapes shared by several groups of the API (mirrors backend/app/schemas.py).

export type Color = 'white' | 'black'

// The player's category, cut from their rating (backend rating_service).
export type Category = 'beginner' | 'intermediate' | 'advanced' | 'expert'

// Stockfish's view of one position. Evaluations are from White's point of view.
export interface PositionAnalysis {
  fen: string
  best_move: string
  evaluation: string
  depth: number
  line: string
}

// A move analysed by Stockfish (/api/engine/analysis): the positions before and after it, and its class.
export interface MoveAnalysis {
  before_move_analysis: PositionAnalysis
  after_move_analysis: PositionAnalysis
  move_classification: string
  move_delta: number
}

// One analysed move of the user, as /api/report/stats takes them (ply is 0-based: even = White).
export interface AnalysedMove extends MoveAnalysis {
  ply: number
  san: string
}
