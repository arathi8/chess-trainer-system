import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Chess } from 'chess.js'
import type { Square } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import type { Arrow } from 'react-chessboard'
import type { Color } from '../api/types'
import { useFitSquare } from '../useFitSquare'
import EvalBar from './EvalBar'

// Tints the origin and destination squares of the move on the board, as lichess does.
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(155, 199, 0, 0.41)' }

// Click-to-move: the picked piece's square, and dots on the squares it can move to (rings on captures).
const PICKED_STYLE: CSSProperties = { backgroundColor: 'rgba(20, 85, 30, 0.5)' }
const TARGET_STYLE: CSSProperties = { background: 'radial-gradient(circle, rgba(20, 85, 30, 0.5) 19%, transparent 20%)' }
const CAPTURE_STYLE: CSSProperties = { background: 'radial-gradient(circle, transparent 79%, rgba(20, 85, 30, 0.45) 80%)' }

function pickedStyles(board: Chess, square: Square): Record<string, CSSProperties> {
  const styles: Record<string, CSSProperties> = { [square]: PICKED_STYLE }
  for (const move of board.moves({ square, verbose: true })) {
    styles[move.to] = move.captured ? CAPTURE_STYLE : TARGET_STYLE
  }
  return styles
}

const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1']
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

interface ChessBoardViewProps {
  position: string
  orientation: Color
  // The side whose pieces the user may move now ('w' or 'b'), or null when the board is only for viewing.
  movable: 'w' | 'b' | null
  // Plays a move from the position; returns whether it was accepted (the piece goes back otherwise).
  onMove: (from: Square, to: Square) => boolean
  // The move that led to the position, highlighted.
  lastMove?: { from: string; to: string }
  // Extra marks (hints) and arrows.
  squareStyles?: Record<string, CSSProperties>
  arrows?: Arrow[]
  // Stockfish's evaluation of the position, for the bar beside the board; none (no bar) while it is unknown or
  // must stay hidden (a training game in progress).
  evaluation?: string | null
  // Shown above and below the board (player rows, navigation controls, notices). The board takes the
  // largest square that fits beside them, so the area never scrolls.
  above?: ReactNode
  below?: ReactNode
}

// The board of every mode: coordinates, the last move highlighted, moves by dragging or by clicking a
// piece and then a square, and a size that fits its area.
export default function ChessBoardView({
  position,
  orientation,
  movable,
  onMove,
  lastMove,
  squareStyles,
  arrows,
  evaluation,
  above,
  below
}: ChessBoardViewProps) {
  const { ref, size } = useFitSquare<HTMLDivElement>()

  // Click-to-move: the square picked, with the position it was picked in. A pick ends by itself when the
  // position changes (a move, navigation), or when its piece can no longer be moved.
  const [pick, setPick] = useState<{ square: Square; position: string } | null>(null)
  const board = new Chess(position)
  const isPickable = (color?: string) => movable !== null && color === movable
  const activePick =
    pick && pick.position === position && isPickable(board.get(pick.square)?.color) ? pick.square : null

  const onSquareClick = (square: Square, pieceType?: string) => {
    if (activePick && square !== activePick && onMove(activePick, square)) return
    setPick(isPickable(pieceType?.[0]) && square !== activePick ? { square, position } : null)
  }

  // react-chessboard keeps the handlers it had when a drag started: a piece picked up while the engine
  // was thinking would be dropped with that stale state. The board calls the latest ones.
  const handlersRef = useRef({ onMove, onSquareClick })
  useLayoutEffect(() => {
    handlersRef.current = { onMove, onSquareClick }
  })

  const ranks = orientation === 'white' ? RANKS : [...RANKS].reverse()
  const files = orientation === 'white' ? FILES : [...FILES].reverse()

  return (
    <div className="board-area" ref={ref} style={size ? ({ '--board-size': `${size}px` } as CSSProperties) : undefined}>
      {above}
      <div className="board-wrap" data-fit>
        {evaluation && <EvalBar evaluation={evaluation} fen={position} orientation={orientation} />}
        <div className="rank-labels">{ranks.map(rank => <span key={rank}>{rank}</span>)}</div>
        <div className="chessboard-container">
          <Chessboard
            options={{
              position,
              boardOrientation: orientation,
              // The coordinates are drawn around the board (rank-labels, file-labels), not inside its squares.
              showNotation: false,
              allowDragging: movable !== null,
              squareStyles: {
                ...(lastMove && { [lastMove.from]: LAST_MOVE_STYLE, [lastMove.to]: LAST_MOVE_STYLE }),
                ...squareStyles,
                ...(activePick && pickedStyles(board, activePick))
              },
              arrows: arrows ?? [],
              onPieceDrop: ({ sourceSquare, targetSquare }) =>
                Boolean(sourceSquare && targetSquare) &&
                handlersRef.current.onMove(sourceSquare as Square, targetSquare as Square),
              onSquareClick: ({ square, piece }) => handlersRef.current.onSquareClick(square as Square, piece?.pieceType)
            }}
          />
        </div>
        <div className="file-labels">{files.map(file => <span key={file}>{file}</span>)}</div>
      </div>
      {below}
    </div>
  )
}
