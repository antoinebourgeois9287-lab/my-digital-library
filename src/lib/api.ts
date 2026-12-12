import axios, { AxiosError } from 'axios'

export interface ApiErrorPayload {
  message: string
  status?: number
  isOffline?: boolean
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: 10_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(
      new AxiosError(
        'No network connection. Please reconnect and try again.',
        'ERR_OFFLINE',
        config,
      ),
    )
  }
  return config
})

export function normalizeApiError(error: unknown): ApiErrorPayload {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_OFFLINE' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return {
        message: 'You appear to be offline. Reconnect to reach the API.',
        isOffline: true,
      }
    }
    const googleMessage = (
      error.response?.data as { error?: { message?: string } } | undefined
    )?.error?.message
    return {
      message: googleMessage || error.message || 'Network request failed.',
      status: error.response?.status,
    }
  }
  if (error instanceof Error) {
    return { message: error.message }
  }
  return { message: 'An unexpected error occurred.' }
}
