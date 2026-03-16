import axios from 'axios'
import type { ApiError } from '../types'

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  timeout: 120_000, // 2 minutes for LLM inference
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError: ApiError = {
      error: error.response?.data?.error ?? 'NETWORK_ERROR',
      message: error.response?.data?.message ?? error.message ?? 'An unexpected error occurred',
    }
    return Promise.reject(apiError)
  },
)
