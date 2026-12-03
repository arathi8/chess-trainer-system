// The app's one HTTP client: every call to the backend goes through apiFetch, which sends the stored
// login and the interface's language, and turns failures into an ApiError carrying the backend's message.
import i18n, { currentLanguage } from '../i18n'
import { pt } from '../i18n/locales/pt'
import type { Messages } from '../i18n/locales/pt'

export const API_BASE_URL = 'http://localhost:8000/api'

export class ApiError extends Error {
  status: number
  // The backend's error code (backend/app/routers/errors.py), or a client one ('network', 'unexpected').
  code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.status = status
    this.code = code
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

type ErrorCode = keyof Messages['errors']
type FieldName = keyof Messages['fields']

// Every language has the same keys as pt.ts.
const isErrorCode = (code: unknown): code is ErrorCode => typeof code === 'string' && Object.hasOwn(pt.errors, code)
const isFieldName = (field: string): field is FieldName => Object.hasOwn(pt.fields, field)

// The error in the interface's language, from the code and params the backend sends. A code this client
// does not know falls back to the backend's English `detail`.
function errorMessage(data: unknown, status: number): { code: string; message: string } {
  const { code, params, detail } = (data ?? {}) as { code?: unknown; params?: Record<string, unknown>; detail?: unknown }
  if (code === 'validation_error') {
    const fields = Array.isArray(params?.fields) ? (params.fields as string[]) : []
    const names = fields.map(field => (isFieldName(field) ? i18n.t(`fields.${field}`) : field))
    return { code, message: i18n.t('errors.validation_error', { fields: names.join(', ') }) }
  }
  if (isErrorCode(code)) return { code, message: i18n.t(`errors.${code}`, params ?? {}) }
  if (typeof detail === 'string') return { code: typeof code === 'string' ? code : 'unexpected', message: detail }
  return { code: 'unexpected', message: i18n.t('errors.unexpected', { status }) }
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
    throw new ApiError(i18n.t('errors.network'), 0, 'network')
  }
  if (!response.ok && !allow.includes(response.status)) {
    const { code, message } = errorMessage(await response.json().catch(() => null), response.status)
    throw new ApiError(message, response.status, code)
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

// The message to show for a failed call: the translated API error, or a generic one.
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : i18n.t('errors.generic'))

export const apiGet = <T>(path: string) => apiRequest<T>(path)
export const apiPost = <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: 'POST', body })
