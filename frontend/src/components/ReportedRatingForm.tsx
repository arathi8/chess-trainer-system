import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '../api/client'
import { PLATFORMS, reportRating } from '../api/learningPath'
import type { Platform, Rating } from '../api/learningPath'

interface ReportedRatingFormProps {
  current?: Rating | null
  onSaved: (rating: Rating) => void
}

// The rating the user has on another platform (Lichess, Chess.com, FIDE): before any assessment it seeds the
// estimate; afterwards it is kept for reference.
export default function ReportedRatingForm({ current, onSaved }: ReportedRatingFormProps) {
  const { t } = useTranslation()
  const [platform, setPlatform] = useState<Platform>(current?.reported_platform ?? 'lichess')
  const [value, setValue] = useState(current?.reported_rating ? String(current.reported_rating) : '')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage(null)
    try {
      const saved = await reportRating(platform, Number(value))
      onSaved(saved)
      setMessage(t('path.reported.saved'))
    } catch (err) {
      setMessage(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="settings-form reported-rating" onSubmit={submit}>
      <div className="reported-rating-fields">
        <label>
          {t('path.reported.platform')}
          <select value={platform} onChange={e => setPlatform(e.target.value as Platform)}>
            {PLATFORMS.map(id => (
              <option key={id} value={id}>{t(`path.platform.${id}`)}</option>
            ))}
          </select>
        </label>
        <label>
          {t('path.reported.rating')}
          <input type="number" required min={100} max={3500} value={value} onChange={e => setValue(e.target.value)} />
        </label>
      </div>
      <button className="outline-btn full" type="submit" disabled={saving}>{t('path.reported.save')}</button>
      {message && <p className="message system">{message}</p>}
    </form>
  )
}
