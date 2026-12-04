import { useTranslation } from 'react-i18next'
import { Book, Plus, Upload } from './icons'

interface ToolsMenuProps {
  onFreeGame: () => void
  onCoachedGame: () => void
  onRepertoire: () => void
  onAnalyseGame: () => void
}

// The tools, straight from the home screen: the training plan recommends them, but they are always at hand.
export default function ToolsMenu({ onFreeGame, onCoachedGame, onRepertoire, onAnalyseGame }: ToolsMenuProps) {
  const { t } = useTranslation()
  const tools = [
    { label: t('tools.freeGame'), hint: t('tools.freeGameHint'), icon: <Plus />, onClick: onFreeGame },
    { label: t('tools.coachedGame'), hint: t('tools.coachedGameHint'), icon: <Book />, onClick: onCoachedGame },
    { label: t('tools.repertoire'), hint: t('tools.repertoireHint'), icon: <Book />, onClick: onRepertoire },
    { label: t('tools.analyseGame'), hint: t('tools.analyseGameHint'), icon: <Upload />, onClick: onAnalyseGame }
  ]
  return (
    <div className="tools-menu">
      <span className="eyebrow small">{t('tools.eyebrow')}</span>
      <div className="tools-grid">
        {tools.map(tool => (
          <button key={tool.label} className="tool-card" onClick={tool.onClick}>
            {tool.icon}
            <b>{tool.label}</b>
            <small>{tool.hint}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
