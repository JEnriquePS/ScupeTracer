import { apiClient } from '../../core/api/client'

export interface HealthStatus {
  status: 'ok' | 'error'
  ollama: 'connected' | 'disconnected'
  model: string
}

export async function getHealth(): Promise<HealthStatus> {
  const { data } = await apiClient.get<HealthStatus>('/health')
  return data
}

export interface ModelsResponse {
  models: string[]
}

export async function getAvailableModels(): Promise<string[]> {
  const { data } = await apiClient.get<ModelsResponse>('/modeling/models')
  return data.models
}
