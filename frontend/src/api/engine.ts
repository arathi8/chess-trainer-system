// /api/engine: the only endpoints that run Stockfish.
import { apiPost } from './client'
import type { MoveAnalysis, PositionAnalysis } from './types'

// Stockfish's reply. Training mode: varied replies and lenient on early mistakes (see engine_service);
// `grace_applied` tells that it went easy on the previous move.
export const fetchEngineMove = (fen: string) =>
  apiPost<{ engine_move: string; grace_applied: boolean }>('/engine/move', { fen, training: true })

// A move analysed (two depth-20 searches, a few seconds).
export const fetchMoveAnalysis = (fen: string, move: string) =>
  apiPost<MoveAnalysis>('/engine/analysis', { fen, move })

// One position evaluated.
export const fetchPositionAnalysis = (fen: string) => apiPost<PositionAnalysis>('/engine/position', { fen })
