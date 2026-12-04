// /api/users/me (rating, assessments, reviews, learning path): the user's level and their training plan.
import { apiGet, apiPost, apiRequest } from './client'
import type { FamousGame, RepertoireOpening } from './repertoire'
import type { GameStats } from './report'
import type { Category, Color } from './types'

export type Platform = 'fide' | 'lichess' | 'chesscom_rapid' | 'chesscom_blitz'
export const PLATFORMS: Platform[] = ['fide', 'lichess', 'chesscom_rapid', 'chesscom_blitz']

// Mirrors RatingOut: the estimated rating on a FIDE-like scale and its category, null before any estimate.
export interface Rating {
  rating: number | null
  category: Category | null
  assessments: number
  reported_platform: Platform | null
  reported_rating: number | null
}

export interface Assessment {
  id: number
  accuracy: number
  analysed_moves: number
  blunders: number
  performance: number
  rating_before: number | null
  rating_after: number
  color: Color | null
  opening_to_study: string | null
  created_at: string
}

export type PathStage = 'assessment' | 'repertoire' | 'coached' | 'analysis' | 'reassessment'
export type SkippableStage = 'repertoire' | 'coached' | 'analysis'
// As the backend names it; the coached game keeps it as 'on-demand' (CommentMode).
export type PathCommentMode = 'every' | 'on_demand'

export interface PathStageProgress {
  stage: PathStage
  progress: number
  target: number
  done: boolean
  skipped: boolean
}

export interface OpeningRecommendation {
  opening: RepertoireOpening
  color: Color
  reason: 'focus' | 'assessment' | 'curated'
  completed: number
  total: number
}

export interface OwnGameRecommendation {
  id: number
  created_at: string
  event: string | null
  white: string | null
  black: string | null
  result: string | null
  opening: string | null
}

// The one action the path proposes now.
export interface NextStep {
  kind: 'assessment' | 'repertoire' | 'coached' | 'review_own' | 'review_famous' | 'play'
  opening: string | null
  color: Color | null
  game_id: number | null
  famous_id: string | null
}

export interface FocusOpening {
  name: string
  color: Color
}

export interface PathSettings {
  focus_openings: FocusOpening[]
  comment_mode: PathCommentMode | null
}

// Mirrors LearningPathOut: the current cycle, worked out by the backend from what the user did.
export interface LearningPath {
  cycle: number
  rating: number | null
  category: Category | null
  assessments: number
  current_stage: PathStage
  stages: PathStageProgress[]
  recommendations: {
    openings: OpeningRecommendation[]
    own_game: OwnGameRecommendation | null
    famous_game: FamousGame | null
    analysis_left: { own: boolean; famous: boolean }
  }
  next: NextStep
  settings: PathSettings
}

// A game analysed for the path: one of the user's own (ref: its id) or a famous one (ref: its id).
export interface ReviewRef {
  source: 'own' | 'famous'
  ref: string
}

export const fetchRating = () => apiGet<Rating>('/users/me/rating')

export const reportRating = (platform: Platform, rating: number) =>
  apiRequest<Rating>('/users/me/rating', { method: 'PUT', body: { platform, rating } })

// The server works out the performance and the new rating from the game's stats.
export const saveAssessment = (stats: GameStats, color: Color) =>
  apiPost<Assessment>('/users/me/assessments', { stats, color })

export const fetchAssessments = () => apiGet<Assessment[]>('/users/me/assessments')

export const saveReview = (review: ReviewRef) => apiPost<void>('/users/me/reviews', review)

export const fetchLearningPath = () => apiGet<LearningPath>('/users/me/learning-path')

export const savePathSettings = (settings: PathSettings) =>
  apiRequest<LearningPath>('/users/me/learning-path/settings', { method: 'PUT', body: settings })

export const skipStage = (stage: SkippableStage) => apiPost<LearningPath>('/users/me/learning-path/skip', { stage })
