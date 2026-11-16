import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  addFriend,
  deleteGame,
  deletePhoto,
  fetchFriends,
  fetchGames,
  removeFriend,
  updateProfile,
  uploadPhoto
} from '../auth'
import type { Friend, SavedGame, UserProfile } from '../auth'
import { resizeToAvatar } from '../imageUtils'
import Avatar from './Avatar'
import LLMProfileSettings from './LLMProfileSettings'

const ArrowLeft = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M19 12H5M12 19l-7-7 7-7"/>
  </svg>
)

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Algo deu errado. Tente novamente.')

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

const gameTitle = (game: SavedGame) => `${game.white ?? '?'} vs ${game.black ?? '?'}`

interface ProfilePageProps {
  user: UserProfile
  photoUrl: string | null
  onUserChange: (user: UserProfile) => void
  onPhotoChange: (photo: Blob | null) => void
  onReviewGame: (pgn: string) => void
  onLogout: () => void
  onBack: () => void
}

export default function ProfilePage({
  user,
  photoUrl,
  onUserChange,
  onPhotoChange,
  onReviewGame,
  onLogout,
  onBack
}: ProfilePageProps) {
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
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [friendName, setFriendName] = useState('')
  const [friendError, setFriendError] = useState<string | null>(null)
  const [games, setGames] = useState<SavedGame[] | null>(null)
  const [gamesError, setGamesError] = useState<string | null>(null)

  useEffect(() => {
    fetchFriends()
      .then(setFriends)
      .catch(err => {
        setFriends([])
        setFriendError(errorText(err))
      })
    fetchGames()
      .then(setGames)
      .catch(err => {
        setGames([])
        setGamesError(errorText(err))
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
      setProfileMessage({ ok: true, text: 'Perfil atualizado.' })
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

  const handleAddFriend = async (e: FormEvent) => {
    e.preventDefault()
    setFriendError(null)
    try {
      const friend = await addFriend(friendName.trim())
      setFriends(prev => [...(prev ?? []), friend].sort((a, b) => a.username.localeCompare(b.username)))
      setFriendName('')
    } catch (err) {
      setFriendError(errorText(err))
    }
  }

  const handleRemoveFriend = async (friend: Friend) => {
    if (!window.confirm(`Remover ${friend.username} dos seus amigos?`)) return
    setFriendError(null)
    try {
      await removeFriend(friend.id)
      setFriends(prev => (prev ?? []).filter(f => f.id !== friend.id))
    } catch (err) {
      setFriendError(errorText(err))
    }
  }

  const handleDeleteGame = async (game: SavedGame) => {
    if (!window.confirm('Excluir esta partida do histórico?')) return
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
          <button className="outline-btn" onClick={onBack}>
            <ArrowLeft /> Início
          </button>
          <button className="outline-btn" onClick={onLogout}>
            Sair
          </button>
        </div>
      </header>

      <div className="profile-page">
        <section className="profile-section">
          <span className="eyebrow small">PERFIL</span>
          <div className="profile-head">
            <Avatar username={user.username} photoUrl={photoUrl} large />
            <div>
              <h1>{user.username}</h1>
              <p className="profile-meta">{user.email} · membro desde {formatDate(user.created_at)}</p>
              <div className="form-actions">
                <label className={`outline-btn file-btn${photoBusy ? ' disabled' : ''}`}>
                  {user.has_photo ? 'Trocar foto' : 'Adicionar foto'}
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
                    Remover foto
                  </button>
                )}
              </div>
              {photoError && <div className="form-error" role="alert">{photoError}</div>}
            </div>
          </div>

          <form className="settings-form" onSubmit={handleSaveProfile}>
            <label>
              Nome de jogador
              <input
                required
                pattern="[A-Za-z0-9_]{3,20}"
                title="De 3 a 20 caracteres: letras, números e _"
                value={username}
                onChange={e => setUsername(e.target.value)}
              />
            </label>
            <label>
              Nome real
              <input required maxLength={120} value={realName} onChange={e => setRealName(e.target.value)} />
            </label>
            <label>
              Idade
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
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </form>
        </section>

        <LLMProfileSettings />

        <section className="profile-section">
          <span className="eyebrow small">AMIGOS</span>
          <h2>Seus amigos</h2>

          <form className="inline-form" onSubmit={handleAddFriend}>
            <input
              required
              maxLength={32}
              placeholder="Nome de jogador do amigo"
              value={friendName}
              onChange={e => setFriendName(e.target.value)}
            />
            <button type="submit" className="primary-action">Adicionar</button>
          </form>
          {friendError && <div className="form-error" role="alert">{friendError}</div>}

          {friends === null ? (
            <p className="message system">Carregando...</p>
          ) : friends.length === 0 ? (
            <p className="message system">Você ainda não adicionou amigos.</p>
          ) : (
            <ul className="profile-list">
              {friends.map(friend => (
                <li key={friend.id}>
                  <span className="avatar">{friend.username.slice(0, 2).toUpperCase()}</span>
                  <span className="grow">{friend.username}</span>
                  <button className="outline-btn" onClick={() => handleRemoveFriend(friend)}>Remover</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-section">
          <span className="eyebrow small">HISTÓRICO</span>
          <h2>Suas partidas</h2>
          {gamesError && <div className="form-error" role="alert">{gamesError}</div>}

          {games === null ? (
            <p className="message system">Carregando...</p>
          ) : games.length === 0 ? (
            <p className="message system">
              Suas partidas contra o Stockfish aparecem aqui quando terminam.
            </p>
          ) : (
            <ul className="profile-list">
              {games.map(game => (
                <li key={game.id}>
                  <span className="grow">
                    {gameTitle(game)}
                    <small>{formatDate(game.created_at)}{game.result ? ` · ${game.result}` : ''}</small>
                  </span>
                  <button className="outline-btn" onClick={() => onReviewGame(game.pgn)}>Revisar</button>
                  <button className="outline-btn" onClick={() => handleDeleteGame(game)}>Excluir</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
