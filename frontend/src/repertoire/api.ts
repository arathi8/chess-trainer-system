import { Chess } from 'chess.js'
import { API_BASE_URL } from '../api'
import { authHeaders } from '../auth'
import type { GameStats } from '../components/GameReport'
import type { LLMConfig } from '../llmConfig'

export type Color = 'white' | 'black'

// Mirrors RepertoireOpening / RepertoireFamily in chess_trainer_system_server.py.
export interface RepertoireOpening {
  name: string
  eco: string
  reference_line: string
  lines: number
  default_color: Color
}

export interface RepertoireFamily extends RepertoireOpening {
  variations: RepertoireOpening[]
}

// Mirrors RepertoireNode: san/uci are null only on the root (starting position).
export interface RepertoireNode {
  san: string | null
  uci: string | null
  fen: string
  ply: number
  popularity: number
  opening: { eco: string; name: string } | null
  // Most mainstream first; empty at the end of a line
  children: RepertoireNode[]
}

export interface RepertoireTree {
  name: string
  eco: string
  reference_line: string
  lines: number
  tree: RepertoireNode
}

// Mirrors PositionAnalysis (/api/engine/position). Evaluations are from White's point of view.
export interface PositionAnalysis {
  fen: string
  best_move: string
  evaluation: string
  depth: number
  line: string
}

export interface MoveAnalysis {
  before_move_analysis: PositionAnalysis
  after_move_analysis: PositionAnalysis
  move_classification: string
  move_delta: number
}

async function requestJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body)
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(data?.detail ?? `HTTP error: ${response.status}`)
  }
  return data as T
}

const getJson = <T>(path: string) => requestJson<T>(path)

// Stockfish evaluation of one move (two depth-20 searches, a few seconds).
export const fetchMoveAnalysis = (fen: string, move: string): Promise<MoveAnalysis> =>
  requestJson<MoveAnalysis>('/engine/analysis', { fen, move })

// Stockfish evaluation of one position.
const fetchPositionAnalysis = (fen: string): Promise<PositionAnalysis> =>
  requestJson<PositionAnalysis>('/engine/position', { fen })

// Stockfish's reply. Training mode: varied replies and lenient on early mistakes (see engine_service).
export const fetchEngineMove = (fen: string): Promise<{ engine_move: string; grace_applied: boolean }> =>
  requestJson('/engine/move', { fen, training: true })

// One analysed user move, in the shape /api/report/stats expects (ply is 0-based: even = White).
export interface AnalysedMove extends MoveAnalysis {
  ply: number
  san: string
}

// --- LLM coach (BYOK settings travel with each request, as in the rest of the app) ---

// The coach gets Stockfish's results ready, as in the other modes: they are asked from the engine first.
// Without them (Stockfish failed) the coach still answers, and its prompt says the evaluation is missing.
const orNull = <T>(analysis: Promise<T>): Promise<T | null> =>
  analysis.catch(err => {
    console.error('Engine analysis for the coach failed:', err)
    return null
  })

const coachText = (path: string, body: object): Promise<string> =>
  requestJson<{ text: string }>(`/coach/${path}`, body).then(data => data.text)

// `referenceFen`: the position at the end of the opening's reference line.
export async function fetchOpeningIntro(
  name: string,
  color: Color,
  referenceFen: string,
  llm: LLMConfig | null
): Promise<string> {
  const position_analysis = await orNull(fetchPositionAnalysis(referenceFen))
  return coachText('opening-intro', { name, color, position_analysis, ...llm })
}

// `moves`: UCI moves from the starting position up to and including the move to explain.
export async function fetchTheoryExplanation(
  name: string,
  color: Color,
  moves: string[],
  llm: LLMConfig | null
): Promise<string> {
  const before = new Chess()
  moves.slice(0, -1).forEach(uci => before.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }))
  const move_analysis = await orNull(fetchMoveAnalysis(before.fen(), moves[moves.length - 1]))
  return coachText('theory-move', { name, color, moves, move_analysis, ...llm })
}

export const fetchGameStats = (payload: {
  user_color: Color
  pgn: string
  moves: AnalysedMove[]
  total_user_moves: number
}): Promise<GameStats> => requestJson<{ stats: GameStats }>('/report/stats', payload).then(data => data.stats)

export async function fetchRepertoireCatalog(): Promise<RepertoireFamily[]> {
  const data = await getJson<{ families: RepertoireFamily[] }>('/repertoire/catalog')
  return data.families
}

export function fetchRepertoireTree(name: string): Promise<RepertoireTree> {
  return getJson<RepertoireTree>(`/repertoire/tree?name=${encodeURIComponent(name)}`)
}
