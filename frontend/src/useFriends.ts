import { useEffect, useState } from 'react'
import {
  acceptFriendRequest,
  deleteFriendRequest,
  fetchFriendRequests,
  fetchFriends,
  removeFriend,
  reportPresence,
  sendFriendRequest
} from './api/account'
import type { Friend, FriendRequests } from './api/account'

// How often the app tells the server it is open, and how often it asks for its friends' status.
// The server counts a user as online for 90 seconds after the last heartbeat.
const HEARTBEAT_MS = 30_000
const REFRESH_MS = 20_000

const fetchSnapshot = () => Promise.all([fetchFriends(), fetchFriendRequests()])

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Algo deu errado. Tente novamente.')

// Keeps the logged-in user online for their friends while the app is open.
export function usePresence(userId: number | null) {
  useEffect(() => {
    if (userId === null) return
    const beat = () => {
      reportPresence().catch(err => console.error('Could not report presence:', err))
    }
    beat()
    const timer = setInterval(beat, HEARTBEAT_MS)
    // Browsers slow timers in background tabs: report again as soon as the tab is back.
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])
}

interface Loaded {
  ownerId: number
  friends: Friend[]
  requests: FriendRequests
}

export interface FriendsState {
  // null until the first load for the current user finishes.
  friends: Friend[] | null
  requests: FriendRequests | null
  // The last refresh failed (for instance the server is unreachable).
  error: string | null
  // The actions below reject with the server's message, for the caller to show.
  sendRequest: (username: string) => Promise<void>
  acceptRequest: (id: number) => Promise<void>
  // Declines a received request or cancels a sent one.
  deleteRequest: (id: number) => Promise<void>
  remove: (friendId: number) => Promise<void>
}

// Friends, their online status and the pending requests of the logged-in user, kept fresh while
// the app is open. Pass null when nobody is logged in.
export function useFriends(userId: number | null): FriendsState {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Reloads after a change the user made, so the lists show it at once.
  const refresh = async () => {
    if (userId === null) return
    try {
      const [friends, requests] = await fetchSnapshot()
      setLoaded({ ownerId: userId, friends, requests })
      setError(null)
    } catch (err) {
      setError(errorText(err))
    }
  }

  // Loads when someone logs in, then keeps the status fresh while the tab is visible.
  useEffect(() => {
    if (userId === null) return
    let cancelled = false
    const load = () => {
      fetchSnapshot()
        .then(([friends, requests]) => {
          if (cancelled) return
          setLoaded({ ownerId: userId, friends, requests })
          setError(null)
        })
        .catch(err => {
          if (!cancelled) setError(errorText(err))
        })
    }
    load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])

  // Data of a previous login is never shown to the next one.
  const current = loaded && loaded.ownerId === userId ? loaded : null

  // Runs a change, then reloads. A failed change rejects without reloading.
  const run = async (action: () => Promise<unknown>) => {
    await action()
    await refresh()
  }

  return {
    friends: current?.friends ?? null,
    requests: current?.requests ?? null,
    error,
    sendRequest: username => run(() => sendFriendRequest(username)),
    acceptRequest: id => run(() => acceptFriendRequest(id)),
    deleteRequest: id => run(() => deleteFriendRequest(id)),
    remove: friendId => run(() => removeFriend(friendId))
  }
}
