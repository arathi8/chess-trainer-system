// /api/auth and /api/users/me: the user's account, profile, games, friends, saved LLM settings and repertoire progress
// (the rating and the learning path are in learningPath.ts).
import { ApiError, apiFetch, apiRequest, getToken, setToken } from './client'
import type { RepertoireOpening } from './repertoire'
import type { Color } from './types'
import type { Language } from '../i18n'

export interface UserProfile {
  id: number
  username: string
  real_name: string
  age: number
  email: string
  created_at: string
  has_photo: boolean
  // null until the user picks a language; the browser's choice applies meanwhile.
  language: Language | null
}

// The saved LLM settings. The API key is never sent back to the browser, only whether one is saved.
export interface LLMSettings {
  provider: string
  model: string
  base_url: string
  has_api_key: boolean
}

export interface LLMSettingsInput {
  provider: string
  // Blank keeps the saved key (same provider only).
  api_key: string
  model: string
  base_url: string
}

export interface FriendUser {
  id: number
  username: string
}

export interface Friend extends FriendUser {
  // Whether the friend's app reported in within the last 90 seconds.
  online: boolean
}

// A pending friend request. `user` is the other side: the sender when received, the receiver when sent.
export interface FriendRequest {
  id: number
  user: FriendUser
  created_at: string
}

export interface FriendRequests {
  received: FriendRequest[]
  sent: FriendRequest[]
}

export interface SavedGame {
  id: number
  pgn: string
  created_at: string
  event: string | null
  white: string | null
  black: string | null
  result: string | null
  // Set on the repertoire's play-outs.
  opening: string | null
  eco: string | null
  // Whether what was worked out on the game is saved (/users/me/analyses).
  has_analysis: boolean
}

export interface RegisterData {
  username: string
  real_name: string
  age: number
  email: string
  password: string
}

interface AuthResponse {
  token: string
  user: UserProfile
}

// --- Account ---

export async function register(data: RegisterData): Promise<UserProfile> {
  const result = await apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: data })
  setToken(result.token)
  return result.user
}

export async function login(email: string, password: string): Promise<UserProfile> {
  const result = await apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } })
  setToken(result.token)
  return result.user
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST' })
  } catch (err) {
    // An expired or unreachable login is as good as ended: the local token goes either way.
    console.error('Logout error:', err)
  } finally {
    setToken(null)
  }
}

// Resolves the stored login. A token the server rejects is discarded.
export async function restoreSession(): Promise<UserProfile | null> {
  if (!getToken()) return null
  try {
    return await apiRequest<UserProfile>('/users/me')
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) setToken(null)
    return null
  }
}

// --- Profile ---

export const updateProfile = (changes: Partial<Pick<UserProfile, 'username' | 'real_name' | 'age' | 'language'>>) =>
  apiRequest<UserProfile>('/users/me', { method: 'PATCH', body: changes })

// --- Photo ---

export async function fetchPhoto(): Promise<Blob | null> {
  const response = await apiFetch('/users/me/photo', {}, [404])
  return response.status === 404 ? null : response.blob()
}

export async function uploadPhoto(image: Blob): Promise<UserProfile> {
  const response = await apiFetch('/users/me/photo', {
    method: 'PUT',
    headers: { 'Content-Type': image.type || 'application/octet-stream' },
    body: image
  })
  return response.json()
}

export const deletePhoto = () => apiRequest<void>('/users/me/photo', { method: 'DELETE' })

// --- LLM settings ---

export const fetchLLMSettings = () => apiRequest<LLMSettings | null>('/users/me/llm-settings')

export const saveLLMSettings = (settings: LLMSettingsInput) =>
  apiRequest<LLMSettings>('/users/me/llm-settings', { method: 'PUT', body: settings })

export const deleteLLMSettings = () => apiRequest<void>('/users/me/llm-settings', { method: 'DELETE' })

// --- Game history ---

export const fetchGames = () => apiRequest<SavedGame[]>('/users/me/games?limit=200')

export const fetchGame = (id: number) => apiRequest<SavedGame>(`/users/me/games/${id}`)

export const saveGame = (pgn: string) =>
  apiRequest<SavedGame>('/users/me/games', { method: 'POST', body: { pgn } })

export const deleteGame = (id: number) => apiRequest<void>(`/users/me/games/${id}`, { method: 'DELETE' })

// --- Friends ---

export const fetchFriends = () => apiRequest<Friend[]>('/users/me/friends')

export const removeFriend = (id: number) => apiRequest<void>(`/users/me/friends/${id}`, { method: 'DELETE' })

export const fetchFriendRequests = () => apiRequest<FriendRequests>('/users/me/friends/requests')

// Asks the user to be friends. Nothing connects the two until they accept.
export const sendFriendRequest = (username: string) =>
  apiRequest<FriendRequest>('/users/me/friends/requests', { method: 'POST', body: { username } })

export const acceptFriendRequest = (id: number) =>
  apiRequest<Friend>(`/users/me/friends/requests/${id}/accept`, { method: 'POST' })

// Declines a received request or cancels a sent one.
export const deleteFriendRequest = (id: number) =>
  apiRequest<void>(`/users/me/friends/requests/${id}`, { method: 'DELETE' })

// --- Presence ---

// Heartbeat that keeps the user online for their friends.
export const reportPresence = () => apiRequest<void>('/users/me/presence', { method: 'POST' })

// --- Repertoire progress ---

// Each opening and colour trained, with completed lines out of the opening's lines.
export interface RepertoireProgress {
  opening: RepertoireOpening
  color: Color
  completed: number
  total: number
  updated_at: string
}

export const fetchRepertoireProgress = () => apiRequest<RepertoireProgress[]>('/users/me/repertoire-progress')

// The completed lines of one opening and colour, keyed as the drill keys them (pathKey).
export const fetchCompletedLines = (opening: string, color: Color) =>
  apiRequest<{ lines: string[] }>(
    `/users/me/repertoire-progress/lines?${new URLSearchParams({ opening, color })}`
  ).then(response => response.lines)

export const saveCompletedLine = (opening: string, color: Color, lineKey: string) =>
  apiRequest<void>('/users/me/repertoire-progress/lines', {
    method: 'POST',
    body: { opening, color, line_key: lineKey }
  })
