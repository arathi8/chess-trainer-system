import { API_BASE_URL } from './api'

export interface UserProfile {
  id: number
  username: string
  real_name: string
  age: number
  email: string
  created_at: string
  has_photo: boolean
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
  white: string | null
  black: string | null
  result: string | null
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

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const TOKEN_KEY = 'chesstrainer.auth-token'

// localStorage keeps the user logged in across reloads and tabs. The server can end the login at
// any time, and the token is the only credential stored: the password never is.
export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function setToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch (err) {
    console.error('Could not persist the login:', err)
  }
}

// The backend's `detail` is a message, or a list of validation errors (HTTP 422).
function errorMessage(data: unknown, status: number): string {
  const detail = (data as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const messages = detail
      .map(item => (item as { msg?: unknown })?.msg)
      .filter((msg): msg is string => typeof msg === 'string')
    if (messages.length) return messages.join(' ')
  }
  return `Erro inesperado do servidor (${status}).`
}

// Authorization header of the stored login, to attach to calls made outside this module.
export function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function send(path: string, init: RequestInit & { headers: Record<string, string> }, auth: boolean) {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { ...init.headers, ...(auth ? authHeaders() : {}) }
    })
  } catch {
    throw new ApiError('Não foi possível conectar ao servidor.', 0)
  }
}

async function failure(response: Response): Promise<ApiError> {
  const data = await response.json().catch(() => null)
  return new ApiError(errorMessage(data, response.status), response.status)
}

async function request<T>(
  path: string,
  { method = 'GET', body, auth = true }: { method?: string; body?: unknown; auth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const response = await send(
    path,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    auth
  )
  if (response.status === 204) return undefined as T
  if (!response.ok) throw await failure(response)
  return (await response.json().catch(() => null)) as T
}

// --- Account ---

export async function register(data: RegisterData): Promise<UserProfile> {
  const result = await request<AuthResponse>('/auth/register', { method: 'POST', body: data, auth: false })
  setToken(result.token)
  return result.user
}

export async function login(email: string, password: string): Promise<UserProfile> {
  const result = await request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false
  })
  setToken(result.token)
  return result.user
}

export async function logout(): Promise<void> {
  try {
    await request<void>('/auth/logout', { method: 'POST' })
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
    return await request<UserProfile>('/users/me')
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) setToken(null)
    return null
  }
}

// --- Profile ---

export const updateProfile = (changes: Partial<Pick<UserProfile, 'username' | 'real_name' | 'age'>>) =>
  request<UserProfile>('/users/me', { method: 'PATCH', body: changes })

// --- Photo ---

export async function fetchPhoto(): Promise<Blob | null> {
  const response = await send('/users/me/photo', { headers: {} }, true)
  if (response.status === 404) return null
  if (!response.ok) throw await failure(response)
  return response.blob()
}

export async function uploadPhoto(image: Blob): Promise<UserProfile> {
  const response = await send(
    '/users/me/photo',
    { method: 'PUT', headers: { 'Content-Type': image.type || 'application/octet-stream' }, body: image },
    true
  )
  if (!response.ok) throw await failure(response)
  return response.json()
}

export const deletePhoto = () => request<void>('/users/me/photo', { method: 'DELETE' })

// --- LLM settings ---

export const fetchLLMSettings = () => request<LLMSettings | null>('/users/me/llm-settings')

export const saveLLMSettings = (settings: LLMSettingsInput) =>
  request<LLMSettings>('/users/me/llm-settings', { method: 'PUT', body: settings })

export const deleteLLMSettings = () => request<void>('/users/me/llm-settings', { method: 'DELETE' })

// --- Game history ---

export const fetchGames = () => request<SavedGame[]>('/users/me/games?limit=200')

export const saveGame = (pgn: string) =>
  request<SavedGame>('/users/me/games', { method: 'POST', body: { pgn } })

export const deleteGame = (id: number) => request<void>(`/users/me/games/${id}`, { method: 'DELETE' })

// --- Friends ---

export const fetchFriends = () => request<Friend[]>('/users/me/friends')

export const removeFriend = (id: number) => request<void>(`/users/me/friends/${id}`, { method: 'DELETE' })

export const fetchFriendRequests = () => request<FriendRequests>('/users/me/friends/requests')

// Asks the user to be friends. Nothing connects the two until they accept.
export const sendFriendRequest = (username: string) =>
  request<FriendRequest>('/users/me/friends/requests', { method: 'POST', body: { username } })

export const acceptFriendRequest = (id: number) =>
  request<Friend>(`/users/me/friends/requests/${id}/accept`, { method: 'POST' })

// Declines a received request or cancels a sent one.
export const deleteFriendRequest = (id: number) =>
  request<void>(`/users/me/friends/requests/${id}`, { method: 'DELETE' })

// --- Presence ---

// Heartbeat that keeps the user online for their friends.
export const reportPresence = () => request<void>('/users/me/presence', { method: 'POST' })
