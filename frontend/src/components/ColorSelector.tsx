import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import type { Color } from '../api/types'

interface ColorSelectorProps {
  onSelectColor: (color: Color) => void
  onCancel: () => void
  // Choosing the side the user played in an imported PGN, rather than a new game
  importing?: boolean
  // An imported game's players, from its headers, beside each side.
  players?: { white: string | null; black: string | null }
  // An imported game the user did not play: studied as another players' game.
  onStudy?: () => void
}

export default function ColorSelector({ onSelectColor, onCancel, importing = false, players, onStudy }: ColorSelectorProps) {
  const { t } = useTranslation()
  const sideLabel = (color: Color) => {
    if (!importing) return t(color === 'white' ? 'colorSelector.playWhite' : 'colorSelector.playBlack')
    const name = players?.[color]
    return name ? `${t(`common.${color}`)} · ${name}` : t(`common.${color}`)
  }
  return (
    <Modal
      eyebrow={t(importing ? 'colorSelector.importedEyebrow' : 'colorSelector.newGameEyebrow')}
      title={t(importing ? 'colorSelector.importedTitle' : 'colorSelector.newGameTitle')}
      description={t(importing ? 'colorSelector.importedDescription' : 'colorSelector.newGameDescription')}
      onCancel={onCancel}
    >
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px'
      }}>
        <button
          className="primary-action full"
          onClick={() => onSelectColor('white')}
          style={{ padding: '16px' }}
        >
          ♙ {sideLabel('white')}
        </button>
        <button
          className="primary-action full"
          onClick={() => onSelectColor('black')}
          style={{ padding: '16px' }}
        >
          ♟ {sideLabel('black')}
        </button>
        {importing && onStudy && (
          <button className="outline-btn full" onClick={onStudy} style={{ padding: '14px', flexDirection: 'column', gap: '4px' }}>
            {t('colorSelector.notMine')}
            <small style={{ opacity: 0.75, fontWeight: 400 }}>{t('colorSelector.notMineHint')}</small>
          </button>
        )}
      </div>
    </Modal>
  )
}
