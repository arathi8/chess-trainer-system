import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ROOT, lineEnd, lineTo, navigate } from './moveTree'
import type { MoveTree, Navigation } from './moveTree'

// The move shown on the board, in a tree of moves. It follows the tip (the latest move of the game) as
// moves are played, until the user goes elsewhere (controls, arrow keys, the move list, a link in the
// coach's text); going back to the tip follows it again. The tip is the end of the main line, unless the
// game is still going on while the user opens lines from it: then the caller tells where it is. `start`: the move
// shown first, instead of the tip (ROOT for a loaded game, which opens on its starting position).
export function useMoveNavigation(tree: MoveTree, tip?: string, start?: string) {
  // null: following the tip. Mirrored in a ref, so a navigation can tell at once where it led.
  const [picked, setPickedState] = useState<string | null>(start ?? null)
  const pickedRef = useRef<string | null>(start ?? null)
  const setPicked = useCallback((id: string | null) => {
    pickedRef.current = id
    setPickedState(id)
  }, [])
  const tipId = tip ?? lineEnd(tree, ROOT)
  // Read by the stable callbacks below (the keyboard listener keeps them across moves).
  const latest = useRef({ tree, tipId })
  useLayoutEffect(() => {
    latest.current = { tree, tipId }
  })

  // A move that is no longer in the tree (a new game, a new line) falls back to the tip.
  const cursorId = picked !== null && (picked === ROOT || picked in tree.nodes) ? picked : tipId

  const goTo = useCallback(
    (id: string) => {
      setPicked(id === latest.current.tipId ? null : id)
    },
    [setPicked]
  )

  // Returns the move it led to.
  const onNavigate = useCallback(
    (action: Navigation): string => {
      const { tree, tipId } = latest.current
      const current = pickedRef.current
      const from = current !== null && (current === ROOT || current in tree.nodes) ? current : tipId
      // On the way to the tip, "last" stops there, not at the end of a line opened from it.
      const onTheGame = from === ROOT || lineTo(tree, tipId).some(node => node.id === from)
      const next = action === 'last' && onTheGame ? tipId : navigate(tree, from, action)
      setPicked(next === tipId ? null : next)
      return next
    },
    [setPicked]
  )

  const followTip = useCallback(() => setPicked(null), [setPicked])

  return { cursorId, tipId, atTip: cursorId === tipId, goTo, onNavigate, followTip }
}
