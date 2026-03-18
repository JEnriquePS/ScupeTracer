import { apiClient } from '../../core/api/client'
import type { C4Level, Skeleton } from '../../core/types'
import type { C4Node, C4Edge } from './types'

export interface SpitRequest {
  skeleton: Skeleton
  level: C4Level
  model?: string
}

export interface SpitResponse {
  nodes: C4Node[]
  edges: C4Edge[]
  dsl: string
}

export interface DrillDownRequest {
  workspaceId: string
  containerId: string
  currentLevel: C4Level
  model?: string
}

type StreamEvent =
  | { type: 'token'; content: string }
  | { type: 'retry'; attempt: number }
  | { type: 'done'; nodes: C4Node[]; edges: C4Edge[]; dsl: string }
  | { type: 'error'; message: string }

export async function spitArchitecture(request: SpitRequest): Promise<SpitResponse> {
  const { data } = await apiClient.post<SpitResponse>('/modeling/spit', request)
  return data
}

export async function spitArchitectureStream(
  request: SpitRequest,
  onToken: (token: string) => void,
): Promise<SpitResponse> {
  // fetch + ReadableStream is the correct browser API for streaming.
  // We bypass Vite's proxy (http-proxy buffers SSE) using the backend URL directly.
  // CORS on the backend allows http://localhost:5173.
  const backendUrl = (import.meta.env.VITE_BACKEND_URL as string | undefined) ?? 'http://localhost:8000'

  const response = await fetch(`${backendUrl}/api/modeling/spit-stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`HTTP ${response.status}: ${text}`)
  }

  if (!response.body) {
    throw new Error('Response body is null — streaming not supported in this browser')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (value) {
        buffer += decoder.decode(value, { stream: !done })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          const trimmed = line.trimEnd() // handles \r\n from sse-starlette
          if (!trimmed.startsWith('data: ')) continue
          const payload = trimmed.slice(6).trim()
          if (!payload || payload === '[DONE]') continue

          try {
            const event = JSON.parse(payload) as StreamEvent
            if (event.type === 'token') {
              onToken(event.content)
            } else if (event.type === 'done') {
              return { nodes: event.nodes, edges: event.edges, dsl: event.dsl }
            } else if (event.type === 'error') {
              throw new Error(event.message)
            }
          } catch (e) {
            if (e instanceof SyntaxError) continue
            throw e
          }
        }
      }

      if (done) break
    }
  } finally {
    reader.releaseLock()
  }

  throw new Error('Stream ended without a completion event')
}

export async function drillDown(request: DrillDownRequest): Promise<SpitResponse> {
  const { data } = await apiClient.post<SpitResponse>('/modeling/drilldown', request)
  return data
}

export interface ParseDSLRequest {
  dsl: string
  level?: number
}

export async function parseDSL(request: ParseDSLRequest): Promise<SpitResponse> {
  const { data } = await apiClient.post<SpitResponse>('/modeling/parse-dsl', request)
  return data
}
