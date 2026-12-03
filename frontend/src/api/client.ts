// The app's one HTTP client: every call to the backend goes through apiFetch, which sends the stored
// login and the interface's language, and turns failures into an ApiError carrying the backend's message.
import { currentLanguage } from '../i18n'

export const API_BASE_URL = 'http://localhost:8000/api'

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

export function setToken(token: string | null) {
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

// A request with the stored login (if any). Throws ApiError when the server cannot be reached or answers
// with an error; `allow` lists error statuses the caller handles itself (e.g. 404 for "no photo").
export async function apiFetch(path: string, init: RequestInit = {}, allow: number[] = []): Promise<Response> {
  const token = getToken()
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...init.headers,
        // The coach answers in this language; each request says it, so the backend keeps nothing.
        'Accept-Language': currentLanguage(),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    })
  } catch {
    throw new ApiError('Não foi possível conectar ao servidor.', 0)
  }
  if (!response.ok && !allow.includes(response.status)) {
    const data = await response.json().catch(() => null)
    throw new ApiError(errorMessage(data, response.status), response.status)
  }
  return response
}

// A JSON request: `body` is sent as JSON, and the JSON answer is returned (undefined for 204).
export async function apiRequest<T>(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await apiFetch(
    path,
    body === undefined
      ? { method }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  )
  if (response.status === 204) return undefined as T
  return (await response.json().catch(() => null)) as T
}

export const apiGet = <T>(path: string) => apiRequest<T>(path)
export const apiPost = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body })
