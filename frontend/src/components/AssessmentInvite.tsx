import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import ReportedRatingForm from './ReportedRatingForm'

interface AssessmentInviteProps {
  onStart: () => void
  onDismiss: () => void
}

// Shown after the login while the user has no assessment: one game against Stockfish measures their level
// and builds their training plan; the modal's cancel link puts it off until the next session. A rating from another platform can seed the estimate meanwhile.
export default function AssessmentInvite({ onStart, onDismiss }: AssessmentInviteProps) {
  const { t } = useTranslation()
  return (
    <Modal
      eyebrow={t('path.invite.eyebrow')}
      title={t('path.invite.title')}
      description={t('path.invite.description')}
      onCancel={onDismiss}
    >
      <button className="primary-action full" onClick={onStart}>{t('path.invite.start')}</button>
      <details className="invite-reported">
        <summary>{t('path.invite.haveRating')}</summary>
        <ReportedRatingForm onSaved={() => undefined} />
      </details>
    </Modal>
  )
}
