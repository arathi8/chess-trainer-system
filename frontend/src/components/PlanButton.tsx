import { useTranslation } from 'react-i18next'

interface PlanButtonProps {
  onOpen: () => void
  // The screen was opened from a step of the plan: the button takes the user back to it.
  fromPath?: boolean
}

// The header's way to the training plan, on every screen when signed in.
export default function PlanButton({ onOpen, fromPath = false }: PlanButtonProps) {
  const { t } = useTranslation()
  return (
    <button className={fromPath ? 'primary-action plan-btn' : 'outline-btn'} onClick={onOpen}>
      {t(fromPath ? 'path.backToPath' : 'path.planButton')}
    </button>
  )
}
