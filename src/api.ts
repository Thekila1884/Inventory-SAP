export type BootstrapData = {
  products: any[]
  users: any[]
  dependencies: any[]
  categories: any[]
  suppliers: any[]
  movements: any[]
}

// El proveedor de token lo registra el módulo de autenticación (Firebase Auth)
// cuando esté configurado. El token vive solo en memoria, nunca en localStorage.
let tokenProvider: (() => Promise<string | null>) | null = null
export const setAuthTokenProvider = (provider: (() => Promise<string | null>) | null) => { tokenProvider = provider }

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options?.headers as Record<string, string> || {}) }
  try { const token = await tokenProvider?.(); if (token) headers.Authorization = `Bearer ${token}` } catch { /* sin sesión: el servidor responderá 401 */ }
  const response = await fetch(path, { headers, ...options })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ? `${data.error}${data.reason ? ` · ${data.reason}` : ''}` : 'No se pudo completar la operación')
  return data
}

export const api = {
  bootstrap: () => request<BootstrapData>('/api/bootstrap'),
  createProduct: (record: object) => request<any>('/api/products', { method: 'POST', body: JSON.stringify(record) }),
  createEntity: (kind: string, record: object) => request<any>('/api/entities', { method: 'POST', body: JSON.stringify({ kind, record }) }),
  updateProduct: (id: number, record: object) => request<any>(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(record) }),
  deleteProduct: (id: number) => request<any>(`/api/products/${id}`, { method: 'DELETE' }),
  updateEntity: (kind: string, id: number, record: object) => request<any>(`/api/entities/${kind}/${id}`, { method: 'PUT', body: JSON.stringify({ record }) }),
  deleteEntity: (kind: string, id: number) => request<any>(`/api/entities/${kind}/${id}`, { method: 'DELETE' }),
  createMovement: (record: object) => request<{ movement: any; product: any }>('/api/movements', { method: 'POST', body: JSON.stringify(record) }),
  requestPasswordReset: (email: string) => request<{ ok: true }>('/api/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) }),
  validateResetToken: (token: string) => request<{ valid: boolean; expiresAt: string | null }>('/api/auth/validate-reset-token', { method: 'POST', body: JSON.stringify({ token }) }),
  confirmPasswordReset: (token: string, password: string) => request<{ ok: true }>('/api/auth/confirm-password-reset', { method: 'POST', body: JSON.stringify({ token, password }) }),
}
