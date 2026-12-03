import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ROOT, lineEnd, navigate } from './moveTree'
import type { MoveTree, Navigation } from './moveTree'

// The move shown on the board, in a tree of moves. It follows the end of the main line as moves are
// played, until the user goes elsewhere (controls, arrow keys, the move list, a link in the coach's text);
// going back to that end follows it again.
export function useMoveNavigation(tree: MoveTree) {
  // null: following the end of the main line.
  const [picked, setPicked] = useState<string | null>(null)
  // Read by the stable callbacks below (the keyboard listener keeps them across moves).
  const treeRef = useRef(tree)
  useLayoutEffect(() => {
    treeRef.current = tree
  })

  const tipId = lineEnd(tree, ROOT)
  // A move that is no longer in the tree (a new game, a new line) falls back to the end of the main line.
  const cursorId = picked !== null && (picked === ROOT || picked in tree.nodes) ? picked : tipId

  const goTo = useCallback((id: string) => {
    setPicked(id === lineEnd(treeRef.current, ROOT) ? null : id)
  }, [])

  const onNavigate = useCallback((action: Navigation) => {
    setPicked(current => {
      const tree = treeRef.current
      const tip = lineEnd(tree, ROOT)
      const from = current !== null && (current === ROOT || current in tree.nodes) ? current : tip
      const next = navigate(tree, from, action)
      return next === tip ? null : next
    })
  }, [])

  const followTip = useCallback(() => setPicked(null), [])

  return { cursorId, tipId, atTip: cursorId === tipId, goTo, onNavigate, followTip }
}
