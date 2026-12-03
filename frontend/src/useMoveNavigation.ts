import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ROOT, lineEnd, lineTo, navigate } from './moveTree'
import type { MoveTree, Navigation } from './moveTree'

// The move shown on the board, in a tree of moves. It follows the tip (the latest move of the game) as
// moves are played, until the user goes elsewhere (controls, arrow keys, the move list, a link in the
// coach's text); going back to the tip follows it again. The tip is the end of the main line, unless the
// game is still going on while the user opens lines from it: then the caller tells where it is.
export function useMoveNavigation(tree: MoveTree, tip?: string) {
  // null: following the tip.
  const [picked, setPicked] = useState<string | null>(null)
  const tipId = tip ?? lineEnd(tree, ROOT)
  // Read by the stable callbacks below (the keyboard listener keeps them across moves).
  const latest = useRef({ tree, tipId })
  useLayoutEffect(() => {
    latest.current = { tree, tipId }
  })

  // A move that is no longer in the tree (a new game, a new line) falls back to the tip.
  const cursorId = picked !== null && (picked === ROOT || picked in tree.nodes) ? picked : tipId

  const goTo = useCallback((id: string) => {
    setPicked(id === latest.current.tipId ? null : id)
  }, [])

  const onNavigate = useCallback((action: Navigation) => {
    setPicked(current => {
      const { tree, tipId } = latest.current
      const from = current !== null && (current === ROOT || current in tree.nodes) ? current : tipId
      // On the way to the tip, "last" stops there, not at the end of a line opened from it.
      const onTheGame = from === ROOT || lineTo(tree, tipId).some(node => node.id === from)
      const next = action === 'last' && onTheGame ? tipId : navigate(tree, from, action)
      return next === tipId ? null : next
    })
  }, [])

  const followTip = useCallback(() => setPicked(null), [])

  return { cursorId, tipId, atTip: cursorId === tipId, goTo, onNavigate, followTip }
}
