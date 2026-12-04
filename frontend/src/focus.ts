import type { MouseEvent } from 'react'

// For buttons the arrow keys work around (move list, board controls, links in the coach's text): a mouse
// click does not leave them focused, so Enter does not replay them and no focus ring stays behind.
export const keepFocusOff = (event: MouseEvent) => event.preventDefault()
