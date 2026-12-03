import { useTranslation } from 'react-i18next'
import { CLASSIFICATIONS } from '../chess/classifications'

// The blocks of a game's statistics (/api/report/stats) shared by the post-game report and the
// repertoire's play-out.

interface AccuracyCardProps {
  label: string
  accuracy: number | null
  // A line under the number, e.g. how many moves were analysed.
  note?: string
}

export function AccuracyCard({ label, accuracy, note }: AccuracyCardProps) {
  return (
    <div className="report-accuracy">
      <span>{label}</span>
      <b>{accuracy !== null ? `${accuracy}%` : '—'}</b>
      {note && <small>{note}</small>}
    </div>
  )
}

// How many moves fell in each classification, best to worst.
export function ClassificationCounts({ counts }: { counts: Record<string, number> }) {
  const { t } = useTranslation()
  return (
    <div className="report-counts">
      {CLASSIFICATIONS.map(classification => (
        <div key={classification.code}>
          <span className={`tag ${classification.countClass}`}>{counts[classification.code] ?? 0}</span>
          <span>{t(`classification.${classification.id}`)}</span>
        </div>
      ))}
    </div>
  )
}
