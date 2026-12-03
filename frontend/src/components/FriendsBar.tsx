import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Friend } from '../api/account'
import type { FriendsState } from '../useFriends'

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Algo deu errado. Tente novamente.')

const UsersIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
)

const CloseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

// Friends online first, then by name.
const byStatusThenName = (a: Friend, b: Friend) =>
  Number(b.online) - Number(a.online) || a.username.toLowerCase().localeCompare(b.username.toLowerCase())

interface FriendsBarProps {
  state: FriendsState
}

// A bar docked at the bottom-left corner of every screen while someone is logged in. It sits there
// because the game screen keeps the engine chat's input at the bottom right.
export default function FriendsBar({ state }: FriendsBarProps) {
  const { friends, requests, error, sendRequest, acceptRequest, deleteRequest } = state
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [sending, setSending] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const sorted = [...(friends ?? [])].sort(byStatusThenName)
  const onlineCount = sorted.filter(friend => friend.online).length
  const received = requests?.received ?? []
  const sent = requests?.sent ?? []

  const handleSend = async (e: FormEvent) => {
    e.preventDefault()
    const target = name.trim()
    setSending(true)
    setMessage(null)
    try {
      await sendRequest(target)
      setName('')
      setMessage({ ok: true, text: `Solicitação enviada para ${target}.` })
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) })
    } finally {
      setSending(false)
    }
  }

  const handleRequestAction = async (id: number, action: (id: number) => Promise<void>) => {
    setBusyId(id)
    setMessage(null)
    try {
      await action(id)
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <aside className="friends-bar" aria-label="Amigos">
      {open ? (
        <div className="friends-panel" id="friends-panel">
          <header className="friends-head">
            <span>
              <b>Amigos</b>
              <small>{friends === null ? 'Carregando...' : `${onlineCount} online de ${sorted.length}`}</small>
            </span>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Fechar lista de amigos">
              <CloseIcon />
            </button>
          </header>

          <div className="friends-body">
            {received.length > 0 && (
              <section>
                <h3>Solicitações recebidas</h3>
                <ul className="friends-list">
                  {received.map(request => (
                    <li key={request.id}>
                      <span className="avatar">{request.user.username.slice(0, 2).toUpperCase()}</span>
                      <span className="friend-name">{request.user.username}</span>
                      <button
                        className="primary-action"
                        disabled={busyId === request.id}
                        onClick={() => handleRequestAction(request.id, acceptRequest)}
                      >
                        Aceitar
                      </button>
                      <button
                        className="outline-btn"
                        disabled={busyId === request.id}
                        onClick={() => handleRequestAction(request.id, deleteRequest)}
                      >
                        Recusar
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h3>Seus amigos</h3>
              {friends === null ? (
                <p className="friends-empty">{error ?? 'Carregando...'}</p>
              ) : sorted.length === 0 ? (
                <p className="friends-empty">Você ainda não tem amigos. Envie uma solicitação abaixo.</p>
              ) : (
                <ul className="friends-list">
                  {sorted.map(friend => (
                    <li key={friend.id}>
                      <span className="avatar">
                        {friend.username.slice(0, 2).toUpperCase()}
                        <span
                          className={`status-dot ${friend.online ? 'online' : 'offline'}`}
                          role="img"
                          aria-label={friend.online ? 'Online' : 'Offline'}
                        />
                      </span>
                      <span className="friend-name">{friend.username}</span>
                      <span className={`friend-status ${friend.online ? 'online' : 'offline'}`}>
                        {friend.online ? 'Online' : 'Offline'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {sent.length > 0 && (
              <section>
                <h3>Solicitações enviadas</h3>
                <ul className="friends-list">
                  {sent.map(request => (
                    <li key={request.id}>
                      <span className="avatar">{request.user.username.slice(0, 2).toUpperCase()}</span>
                      <span className="friend-name">
                        {request.user.username}
                        <small>Aguardando resposta</small>
                      </span>
                      <button
                        className="outline-btn"
                        disabled={busyId === request.id}
                        onClick={() => handleRequestAction(request.id, deleteRequest)}
                      >
                        Cancelar
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <form className="friends-add" onSubmit={handleSend}>
            <div className="friends-add-row">
              <input
                required
                maxLength={32}
                placeholder="Nome de jogador"
                aria-label="Nome de jogador para enviar a solicitação"
                value={name}
                onChange={e => setName(e.target.value)}
              />
              <button type="submit" className="primary-action" disabled={sending}>
                Adicionar
              </button>
            </div>
            {message && (
              <div className={message.ok ? 'form-success' : 'form-error'} role="status">
                {message.text}
              </div>
            )}
          </form>
        </div>
      ) : (
        <button
          className="friends-toggle"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          aria-controls="friends-panel"
        >
          <UsersIcon />
          <span>Amigos</span>
          <span className="friends-online-count">
            <span className="status-dot online inline" /> {onlineCount}
          </span>
          {received.length > 0 && (
            <span className="friends-badge" aria-label={`${received.length} solicitações pendentes`}>
              {received.length}
            </span>
          )}
        </button>
      )}
    </aside>
  )
}
