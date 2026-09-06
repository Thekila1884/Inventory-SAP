export type BootstrapData = {
  products: any[]
  users: any[]
  dependencies: any[]
  categories: any[]
  suppliers: any[]
  movements: any[]
}

const request = async <T>(path: string, options?: RequestInit): Promise<T> => {
  const response = await fetch(path, { headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) }, ...options })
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
