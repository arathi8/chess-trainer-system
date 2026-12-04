import type { PathCommentMode } from './api/learningPath'

// When the coach comments a coached game: after every opponent move, or when the user asks. Kept in this
// browser; the training plan's setting (saved in the profile) overrides it when the user changes it there.
export type CommentMode = 'every' | 'on-demand'
const COMMENT_MODE_KEY = 'chesstrainer.comment-mode'

export function loadCommentMode(): CommentMode {
  try {
    return localStorage.getItem(COMMENT_MODE_KEY) === 'on-demand' ? 'on-demand' : 'every'
  } catch {
    return 'every'
  }
}

export function saveCommentMode(mode: CommentMode) {
  try {
    localStorage.setItem(COMMENT_MODE_KEY, mode)
  } catch {
    // The choice then lasts for this game only.
  }
}

export const fromPathCommentMode = (mode: PathCommentMode): CommentMode => (mode === 'on_demand' ? 'on-demand' : 'every')
export const toPathCommentMode = (mode: CommentMode): PathCommentMode => (mode === 'on-demand' ? 'on_demand' : 'every')
