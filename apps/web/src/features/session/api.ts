export interface Session {
  accessToken: string
  tokenType: 'Bearer'
  expiresAt: string
  mustChangePassword: boolean
}

export interface Profile {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
}

export class ApiError extends Error {
  readonly status: number
  readonly fields: { field: string; codes: string[] }[]

  constructor(status: number, fields: { field: string; codes: string[] }[] = []) {
    super('CustomerHub API request failed')
    this.status = status
    this.fields = fields
  }
}

export interface ApiRequestOptions extends RequestInit {
  responseType?: 'json' | 'blob' | 'stream'
  onUploadProgress?: (percent: number) => void
}

function upload<T>(url: string, body: FormData, headers: Headers, options: ApiRequestOptions): Promise<T> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'))
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    const fail = () => reject(new Error('Upload connection failed'))
    xhr.open(options.method ?? 'POST', url)
    xhr.timeout = 120_000
    xhr.responseType = 'json'
    headers.forEach((value, name) => xhr.setRequestHeader(name, value))
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onUploadProgress?.(Math.floor(event.loaded / event.total * 100))
    }
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) reject(new ApiError(xhr.status))
      else resolve(xhr.response as T)
    }
    xhr.onerror = fail
    xhr.ontimeout = fail
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'))
    xhr.onloadend = () => options.signal?.removeEventListener('abort', abort)
    options.signal?.addEventListener('abort', abort, { once: true })
    xhr.send(body)
  })
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}, token?: string): Promise<T> {
  const { responseType = 'json', onUploadProgress, ...request } = options
  const headers = new Headers(request.headers)
  headers.set('Accept', responseType === 'stream' ? 'text/event-stream' : responseType === 'blob' ? '*/*' : 'application/json')
  if (request.body && !(request.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const url = `/api/v1${path}`
  if (onUploadProgress && request.body instanceof FormData) {
    return upload<T>(url, request.body, headers, options)
  }
  const response = await fetch(url, { ...request, headers, cache: 'no-store', credentials: 'omit' })
  if (!response.ok) {
    const details = response.status === 400 ? await response.json().catch(() => null) : null
    throw new ApiError(response.status, Array.isArray(details?.fields) ? details.fields : [])
  }
  if (response.status === 204) return undefined as T
  if (responseType === 'blob') return response.blob() as Promise<T>
  if (responseType === 'stream') return response.body as T
  return response.json() as Promise<T>
}

export type SessionRequest = <T>(path: string, options?: ApiRequestOptions) => Promise<T>
