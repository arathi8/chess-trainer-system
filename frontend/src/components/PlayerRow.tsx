import { useTranslation } from 'react-i18next'
import type { Color } from '../api/types'
import { materialBalance } from '../chess/utils'
import type { MaterialPiece } from '../chess/utils'

// On the dark background the solid glyphs read as the light, White pieces and the hollow ones as Black's, the
// reverse of their Unicode names (as the player's pawn beside the name).
const GLYPHS: Record<Color, Record<MaterialPiece | 'k', string>> = {
  white: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
  black: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' }
}

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white')

interface PlayerRowProps {
  color: Color
  name: string
  detail: string
  // The detail is the engine thinking, highlighted.
  thinking?: boolean
  // The position shown on the board: the material edge is the one there.
  fen: string
  bottom?: boolean
}

// A player beside the board: their colour, name and role and, when ahead in material in the position shown, the
// opponent's pieces they have more of (traded pieces cancel out) and the points ahead, as chess sites show it.
export default function PlayerRow({ color, name, detail, thinking = false, fen, bottom = false }: PlayerRowProps) {
  const { t } = useTranslation()
  const { pieces, advantage } = materialBalance(fen)[color]
  return (
    <div className={`players${bottom ? ' bottom' : ''}`}>
      <div>
        <span className="player-piece" aria-hidden="true">{GLYPHS[color].p}</span>
        <div>
          <b>{name}</b>
          <small className={thinking ? 'thinking' : undefined}>{detail}</small>
        </div>
        {pieces.length > 0 && (
          <span className="material" title={advantage > 0 ? t('material.ahead', { points: advantage }) : undefined}>
            <span className="material-pieces" aria-hidden="true">
              {pieces.map((piece, i) => <span key={i}>{GLYPHS[other(color)][piece]}</span>)}
            </span>
            {advantage > 0 && <span className="material-points">+{advantage}</span>}
          </span>
        )}
      </div>
    </div>
  )
}
