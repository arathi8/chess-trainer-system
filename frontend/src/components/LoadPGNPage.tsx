import { useState } from 'react'
import type { ReactNode } from 'react'
import { Chess } from 'chess.js'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Close, FileUp } from './icons'
import LanguageSwitcher from './LanguageSwitcher'

interface LoadPGNPageProps {
  onPGNLoaded: (pgn: string) => void
  // Signed in: the games analysed before, to open them again with what was worked out.
  savedAnalyses?: ReactNode
  onBack: () => void
}

type LoadError = 'readError' | 'empty' | 'invalid'

export default function LoadPGNPage({ onPGNLoaded, savedAnalyses, onBack }: LoadPGNPageProps) {
  const { t } = useTranslation()
  const [pgnText, setPgnText] = useState('')
  const [error, setError] = useState<LoadError | null>(null)
  
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const content = event.target?.result as string
      setPgnText(content)
      setError(null)
    }
    reader.onerror = () => {
      setError('readError')
    }
    reader.readAsText(file)
  }
  
  const handleLoadPgn = () => {
    if (!pgnText.trim()) {
      setError('empty')
      return
    }
    
    try {
      const testGame = new Chess()
      testGame.loadPgn(pgnText)
      
      setError(null)
      onPGNLoaded(pgnText)
    } catch (err) {
      setError('invalid')
      console.error('PGN parse error:', err)
    }
  }

  return (
    <main className="loader-page">
      <header className="topbar">
        <button className="brand compact" onClick={onBack}>
          <span className="brand-mark">♞</span>
          <span>chess<span className="gold">trainer</span></span>
        </button>
        <div className="top-actions">
          <LanguageSwitcher />
          <button className="icon-btn" onClick={onBack} aria-label={t('common.close')}>
            <Close />
          </button>
        </div>
      </header>
      <section className="loader-card">
        <div className="upload-icon">
          <FileUp />
        </div>
        <span className="eyebrow small">{t('pgnLoader.eyebrow')}</span>
        <h1>{t('pgnLoader.title')}</h1>
        <p>{t('pgnLoader.description')}</p>

        <div style={{ marginBottom: '12px' }}>
          <input
            type="file"
            accept=".pgn,.txt"
            onChange={handleFileUpload}
            style={{
              width: '100%',
              padding: '12px',
              background: '#1a1e1a',
              border: '1px solid #394139',
              borderRadius: '7px',
              color: '#d7d7cc',
              fontSize: '12px',
              cursor: 'pointer'
            }}
          />
        </div>
        
        <textarea 
          value={pgnText} 
          onChange={e => {
            setPgnText(e.target.value)
            setError(null)
          }}
          placeholder={t('pgnLoader.placeholder')}
        />
        
        {error && (
          <div style={{
            padding: '12px',
            background: '#3d2020',
            color: '#ff6b6b',
            borderRadius: '6px',
            marginTop: '12px',
            fontSize: '12px',
            border: '1px solid #5a2a2a'
          }}>
            ⚠️ {t(`pgnLoader.${error}`)}
          </div>
        )}
        
        <button 
          className="primary-action full" 
          onClick={handleLoadPgn}
          style={{ marginTop: '12px' }}
        >
          <ArrowRight /> {t('pgnLoader.submit')}
        </button>
        <button className="back-link" onClick={onBack}>
          <ArrowLeft size={15} /> {t('common.backHome')}
        </button>
      </section>
      {savedAnalyses && (
        <section className="loader-card saved-analyses">
          <span className="eyebrow small">{t('savedAnalyses.eyebrow')}</span>
          <p>{t('savedAnalyses.description')}</p>
          {savedAnalyses}
        </section>
      )}
    </main>
  )
}
