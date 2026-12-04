import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { deleteGame, deletePhoto, fetchGames, fetchRepertoireProgress, updateProfile, uploadPhoto } from '../api/account'
import type { Friend, LLMSettings, RepertoireProgress, SavedGame, UserProfile } from '../api/account'
import type { RepertoireSelection } from './RepertoirePicker'
import type { FriendsState } from '../useFriends'
import { resizeToAvatar } from '../imageUtils'
import Avatar from './Avatar'
import LLMProfileSettings from './LLMProfileSettings'
import { errorText } from '../api/client'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from './icons'
import { percent } from '../chess/utils'
import { categoryLabel, colorLabel } from '../i18n/labels'
import { fetchRating } from '../api/learningPath'
import type { Rating } from '../api/learningPath'
import LanguageSwitcher from './LanguageSwitcher'
import { SavedAnalysisList } from './SavedAnalyses'
import Collapsible from './Collapsible'
import { useSavedAnalyses } from '../useSavedAnalyses'
import type { AnalysisSummary } from '../api/analyses'

// In the interface's language: 03/12/2026 in Portuguese, 12/03/2026 in English.
const formatDate = (iso: string, language: string) =>
  new Date(iso).toLocaleDateString(language === 'pt' ? 'pt-BR' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })

const gameTitle = (game: SavedGame) => `${game.white ?? '?'} vs ${game.black ?? '?'}`

interface ProfilePageProps {
  user: UserProfile
  photoUrl: string | null
  friendsState: FriendsState
  // The LLM settings saved in the profile; undefined while they load.
  llmSettings: LLMSettings | null | undefined
  onLLMSettingsChange: (settings: LLMSettings | null) => void
  onUserChange: (user: UserProfile) => void
  onPhotoChange: (photo: Blob | null) => void
  // Opens one of the history's games for analysis (the learning path counts it).
  onReviewGame: (game: SavedGame) => void
  // Opens an imported or famous game analysed before, with what was worked out on it.
  onRevisitAnalysis: (analysis: AnalysisSummary) => void
  // Opens the repertoire trainer on an opening the user has trained.
  onTrainRepertoire: (selection: RepertoireSelection) => void
  onOpenPlan: () => void
  onLogout: () => void
  onBack: () => void
}

export default function ProfilePage({
  user,
  photoUrl,
  friendsState,
  llmSettings,
  onLLMSettingsChange,
  onUserChange,
  onPhotoChange,
  onReviewGame,
  onRevisitAnalysis,
  onTrainRepertoire,
  onOpenPlan,
  onLogout,
  onBack
}: ProfilePageProps) {
  const { t, i18n } = useTranslation()
  const date = (iso: string) => formatDate(iso, i18n.resolvedLanguage ?? 'pt')

  // --- Profile ---
  const [username, setUsername] = useState(user.username)
  const [realName, setRealName] = useState(user.real_name)
  const [age, setAge] = useState(String(user.age))
  const [profileMessage, setProfileMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  // --- Photo ---
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)

  // --- Friends and games ---
  const { friends, requests, sendRequest, acceptRequest, deleteRequest, remove } = friendsState
  const [friendName, setFriendName] = useState('')
  const [friendNotice, setFriendNotice] = useState<string | null>(null)
  const hasPendingRequests = (requests?.received.length ?? 0) + (requests?.sent.length ?? 0) > 0
  const [friendError, setFriendError] = useState<string | null>(null)
  const [games, setGames] = useState<SavedGame[] | null>(null)
  // The famous and imported games analysed (the games against Stockfish are the history above).
  const { analyses, error: analysesError, remove: removeAnalysis } = useSavedAnalyses(['famous', 'imported'])
  const [gamesError, setGamesError] = useState<string | null>(null)

  useEffect(() => {
    fetchGames()
      .then(setGames)
      .catch(err => {
        setGames([])
        setGamesError(errorText(err))
      })
  }, [])

  // --- Rating (its history and the plan are on the training plan's screen) ---
  const [rating, setRating] = useState<Rating | null>(null)

  useEffect(() => {
    fetchRating()
      .then(setRating)
      .catch(err => console.error('Could not load the rating:', err))
  }, [])

  // --- Repertoire ---
  const [repertoire, setRepertoire] = useState<RepertoireProgress[] | null>(null)
  const [repertoireError, setRepertoireError] = useState<string | null>(null)

  useEffect(() => {
    fetchRepertoireProgress()
      .then(setRepertoire)
      .catch(err => {
        setRepertoire([])
        setRepertoireError(errorText(err))
      })
  }, [])


  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setProfileMessage(null)
    try {
      const updated = await updateProfile({
        username: username.trim(),
        real_name: realName.trim(),
        age: Number(age)
      })
      onUserChange(updated)
      setProfileMessage({ ok: true, text: t('profile.updated') })
    } catch (err) {
      setProfileMessage({ ok: false, text: errorText(err) })
    } finally {
      setSaving(false)
    }
  }

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // lets the same file be picked again
    if (!file) return
    setPhotoBusy(true)
    setPhotoError(null)
    try {
      const image = await resizeToAvatar(file)
      onUserChange(await uploadPhoto(image))
      onPhotoChange(image)
    } catch (err) {
      setPhotoError(errorText(err))
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleRemovePhoto = async () => {
    setPhotoBusy(true)
    setPhotoError(null)
    try {
      await deletePhoto()
      onUserChange({ ...user, has_photo: false })
      onPhotoChange(null)
    } catch (err) {
      setPhotoError(errorText(err))
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleSendRequest = async (e: FormEvent) => {
    e.preventDefault()
    const target = friendName.trim()
    setFriendError(null)
    setFriendNotice(null)
    try {
      await sendRequest(target)
      setFriendName('')
      setFriendNotice(t('profile.requestSent', { username: target }))
    } catch (err) {
      setFriendError(errorText(err))
    }
  }

  const handleFriendAction = async (action: () => Promise<void>) => {
    setFriendError(null)
    setFriendNotice(null)
    try {
      await action()
    } catch (err) {
      setFriendError(errorText(err))
    }
  }

  const handleRemoveFriend = (friend: Friend) => {
    if (!window.confirm(t('profile.confirmRemoveFriend', { username: friend.username }))) return
    return handleFriendAction(() => remove(friend.id))
  }

  const handleDeleteGame = async (game: SavedGame) => {
    if (!window.confirm(t('profile.confirmDeleteGame'))) return
    setGamesError(null)
    try {
      await deleteGame(game.id)
      setGames(prev => (prev ?? []).filter(g => g.id !== game.id))
    } catch (err) {
      setGamesError(errorText(err))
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
          <button className="outline-btn" onClick={onBack}>
            <ArrowLeft /> {t('profile.home')}
          </button>
          <button className="outline-btn" onClick={onLogout}>
            {t('profile.logout')}
          </button>
        </div>
      </header>

      <div className="profile-page">
        <section className="profile-section">
          <span className="eyebrow small">{t('profile.eyebrow')}</span>
          <div className="profile-head">
            <Avatar username={user.username} photoUrl={photoUrl} large />
            <div>
              <h1>{user.username}</h1>
              <p className="profile-meta">{t('profile.memberSince', { email: user.email, date: date(user.created_at) })}</p>
              <p className="profile-meta profile-rating">
                {rating?.rating != null && rating.category
                  ? t('path.ratingLine', { rating: rating.rating, category: categoryLabel(t, rating.category) })
                  : t('path.plan.noLevel')}{' '}
                <button className="link-btn" onClick={onOpenPlan}>{t('path.openPlan')}</button>
              </p>
              <div className="form-actions">
                <label className={`outline-btn file-btn${photoBusy ? ' disabled' : ''}`}>
                  {t(user.has_photo ? 'profile.changePhoto' : 'profile.addPhoto')}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={photoBusy}
                    onChange={handlePhotoSelected}
                  />
                </label>
                {user.has_photo && (
                  <button className="outline-btn" onClick={handleRemovePhoto} disabled={photoBusy}>
                    {t('profile.removePhoto')}
                  </button>
                )}
              </div>
              {photoError && <div className="form-error" role="alert">{photoError}</div>}
            </div>
          </div>

          <form className="settings-form" onSubmit={handleSaveProfile}>
            <label>
              {t('auth.username')}
              <input
                required
                pattern="[A-Za-z0-9_]{3,20}"
                title={t('auth.usernameHint')}
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
            </label>
            <label>
              {t('auth.realName')}
              <input required maxLength={120} value={realName} onChange={e => setRealName(e.target.value)} />
            </label>
            <label>
              {t('auth.age')}
              <input
                required
                type="number"
                min={5}
                max={120}
                value={age}
                onChange={e => setAge(e.target.value)}
              />
            </label>
            {profileMessage && (
              <div className={profileMessage.ok ? 'form-success' : 'form-error'} role="status">
                {profileMessage.text}
              </div>
            )}
            <button type="submit" className="primary-action" disabled={saving}>
              {t(saving ? 'profile.saving' : 'profile.saveChanges')}
            </button>
          </form>
        </section>

        <LLMProfileSettings saved={llmSettings} onSavedChange={onLLMSettingsChange} />

        <section className="profile-section">
          <span className="eyebrow small">{t('profile.friendsEyebrow')}</span>
          <h2>{t('profile.friendsTitle')}</h2>

          <form className="inline-form" onSubmit={handleSendRequest}>
            <input
              required
              maxLength={32}
              placeholder={t('profile.friendPlaceholder')}
              value={friendName}
              onChange={e => setFriendName(e.target.value)}
            />
            <button type="submit" className="primary-action">{t('profile.sendRequest')}</button>
          </form>
          {friendError && <div className="form-error" role="alert">{friendError}</div>}
          {friendNotice && <div className="form-success" role="status">{friendNotice}</div>}

          {(requests?.received.length ?? 0) > 0 && (
            <>
              <h3 className="profile-subtitle">{t('friends.received')}</h3>
              <ul className="profile-list">
                {requests?.received.map(request => (
                  <li key={request.id}>
                    <span className="avatar">{request.user.username.slice(0, 2).toUpperCase()}</span>
                    <span className="grow">{request.user.username}</span>
                    <button
                      className="primary-action"
                      onClick={() => handleFriendAction(() => acceptRequest(request.id))}
                    >
                      {t('friends.accept')}
                    </button>
                    <button
                      className="outline-btn"
                      onClick={() => handleFriendAction(() => deleteRequest(request.id))}
                    >
                      {t('friends.decline')}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {(requests?.sent.length ?? 0) > 0 && (
            <>
              <h3 className="profile-subtitle">{t('friends.sent')}</h3>
              <ul className="profile-list">
                {requests?.sent.map(request => (
                  <li key={request.id}>
                    <span className="avatar">{request.user.username.slice(0, 2).toUpperCase()}</span>
                    <span className="grow">
                      {request.user.username}
                      <small>{t('friends.waiting')}</small>
                    </span>
                    <button
                      className="outline-btn"
                      onClick={() => handleFriendAction(() => deleteRequest(request.id))}
                    >
                      {t('common.cancel')}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {hasPendingRequests && <h3 className="profile-subtitle">{t('profile.friends')}</h3>}
          {friends === null ? (
            <p className="message system">{friendsState.error ?? t('common.loading')}</p>
          ) : friends.length === 0 ? (
            <p className="message system">{t('profile.noFriends')}</p>
          ) : (
            <ul className="profile-list">
              {friends.map(friend => (
                <li key={friend.id}>
                  <span className="avatar">{friend.username.slice(0, 2).toUpperCase()}</span>
                  <span className="grow">
                    {friend.username}
                    <small className={`friend-status ${friend.online ? 'online' : 'offline'}`}>
                      {t(friend.online ? 'friends.online' : 'friends.offline')}
                    </small>
                  </span>
                  <button className="outline-btn" onClick={() => handleRemoveFriend(friend)}>{t('profile.removeFriend')}</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-section">
          <span className="eyebrow small">{t('profile.repertoireEyebrow')}</span>
          <h2>{t('profile.repertoireTitle')}</h2>
          {repertoireError && <div className="form-error" role="alert">{repertoireError}</div>}

          {repertoire === null ? (
            <p className="message system">{t('common.loading')}</p>
          ) : repertoire.length === 0 ? (
            <p className="message system">{t('profile.noRepertoire')}</p>
          ) : (
            <ul className="profile-list">
              {repertoire.map(item => (
                <li key={`${item.opening.name}|${item.color}`}>
                  <span className="grow">
                    {item.opening.eco} {item.opening.name}
                    <small>
                      {t('profile.repertoireProgress', {
                        side: colorLabel(t, item.color).toLocaleLowerCase(),
                        completed: item.completed,
                        total: item.total,
                        percent: percent(item.completed, item.total),
                        date: date(item.updated_at)
                      })}
                    </small>
                    <span className="repertoire-bar">
                      <span style={{ width: `${percent(item.completed, item.total)}%` }} />
                    </span>
                  </span>
                  <button className="outline-btn" onClick={() => onTrainRepertoire({ opening: item.opening, color: item.color })}>
                    {t('profile.trainRepertoire')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-section saved-games">
          <span className="eyebrow small">{t('profile.savedGamesEyebrow')}</span>
          <h2>{t('profile.savedGamesTitle')}</h2>
          {gamesError && <div className="form-error" role="alert">{gamesError}</div>}
          {analysesError && <div className="form-error" role="alert">{analysesError}</div>}

          <Collapsible title={t('profile.againstStockfish')} count={games?.length} open>
            {games === null ? (
              <p className="message system">{t('common.loading')}</p>
            ) : games.length === 0 ? (
              <p className="message system">{t('profile.noGames')}</p>
            ) : (
              <ul className="profile-list">
                {games.map(game => (
                  <li key={game.id}>
                    <span className="grow">
                      {gameTitle(game)}
                      <small>
                        {date(game.created_at)}
                        {game.result ? ` · ${game.result}` : ''}
                        {game.opening ? ` · ${t('profile.repertoireGame', { eco: game.eco ?? '', name: game.opening })}` : ''}
                        {game.has_analysis ? ` · ${t('profile.analysisSaved')}` : ''}
                      </small>
                    </span>
                    <button className="outline-btn" onClick={() => onReviewGame(game)}>{t('profile.review')}</button>
                    <button className="outline-btn" onClick={() => handleDeleteGame(game)}>{t('profile.deleteGame')}</button>
                  </li>
                ))}
              </ul>
            )}
          </Collapsible>

          {(['famous', 'imported'] as const).map(source => {
            const list = analyses?.filter(analysis => analysis.source === source)
            return (
              <Collapsible
                key={source}
                title={t(source === 'famous' ? 'profile.famousGames' : 'profile.importedGames')}
                count={list?.length}
              >
                {list === undefined ? (
                  !analysesError && <p className="message system">{t('common.loading')}</p>
                ) : (
                  <SavedAnalysisList
                    analyses={list}
                    onOpen={onRevisitAnalysis}
                    onDelete={analysis => void removeAnalysis(analysis)}
                    empty={t(source === 'famous' ? 'profile.noFamousGames' : 'profile.noImportedGames')}
                    showSource={false}
                  />
                )}
              </Collapsible>
            )
          })}
        </section>
      </div>
    </main>
  )
}
