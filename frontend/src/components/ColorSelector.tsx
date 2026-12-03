import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import type { Color } from '../api/types'

interface ColorSelectorProps {
  onSelectColor: (color: Color) => void
  onCancel: () => void
  // Choosing the side the user played in an imported PGN, rather than a new game
  importing?: boolean
}

export default function ColorSelector({ onSelectColor, onCancel, importing = false }: ColorSelectorProps) {
  const { t } = useTranslation()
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
          ♙ {t(importing ? 'common.white' : 'colorSelector.playWhite')}
        </button>
        <button
          className="primary-action full"
          onClick={() => onSelectColor('black')}
          style={{ padding: '16px' }}
        >
          ♟ {t(importing ? 'common.black' : 'colorSelector.playBlack')}
        </button>
      </div>
    </Modal>
  )
}
