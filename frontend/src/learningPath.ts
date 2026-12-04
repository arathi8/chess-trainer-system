import type { LearningPath } from './api/learningPath'
import type { FamousGame, RepertoireOpening } from './api/repertoire'
import type { Color } from './api/types'

// What the learning path's buttons open: the app's tools, already set up.
export type PathAction =
  | { kind: 'assessment' }
  // Without an opening: the catalog, to pick any.
  | { kind: 'repertoire'; opening?: RepertoireOpening; color?: Color }
  | { kind: 'coached' }
  | { kind: 'play' }
  | { kind: 'review_own'; gameId: number }
  | { kind: 'review_famous'; game: FamousGame }

// The action of the path's next step.
export function nextAction(path: LearningPath): PathAction {
  const { next, recommendations } = path
  switch (next.kind) {
    case 'repertoire': {
      const pick = recommendations.openings.find(o => o.opening.name === next.opening && o.color === next.color)
      return pick ? { kind: 'repertoire', opening: pick.opening, color: pick.color } : { kind: 'repertoire' }
    }
    case 'review_own':
      return next.game_id !== null ? { kind: 'review_own', gameId: next.game_id } : { kind: 'play' }
    case 'review_famous':
      return recommendations.famous_game ? { kind: 'review_famous', game: recommendations.famous_game } : { kind: 'play' }
    default:
      return { kind: next.kind }
  }
}

// The side to study a famous game from: the winner's (White on a draw).
export const famousGameSide = (game: FamousGame): Color => (game.result === '0-1' ? 'black' : 'white')
