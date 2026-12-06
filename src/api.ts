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
  if (!response.ok) throw new Error(data.error || 'No se pudo completar la operación')
  return data
}

export const api = {
  bootstrap: () => request<BootstrapData>('/api/bootstrap'),
  createProduct: (record: object) => request<any>('/api/products', { method: 'POST', body: JSON.stringify(record) }),
  createEntity: (kind: string, record: object) => request<any>('/api/entities', { method: 'POST', body: JSON.stringify({ kind, record }) }),
  createMovement: (record: object) => request<{ movement: any; product: any }>('/api/movements', { method: 'POST', body: JSON.stringify(record) }),
}
