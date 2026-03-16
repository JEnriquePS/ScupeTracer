import type { WorkspaceState, C4Level } from '../../core/types'
import type { C4Node, C4Edge } from '../visualization/types'

export interface RenderSnapshot {
  version: 1
  projectPath: string
  exportedAt: string
  currentLevel: C4Level
  nodes: C4Node[]
  edges: C4Edge[]
  dsl: string
}

export function exportRenderToFile(
  nodes: C4Node[],
  edges: C4Edge[],
  dsl: string,
  level: C4Level,
  projectPath: string,
): void {
  const snapshot: RenderSnapshot = {
    version: 1,
    projectPath,
    exportedAt: new Date().toISOString(),
    currentLevel: level,
    nodes,
    edges,
    dsl,
  }
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const name = projectPath.split('/').filter(Boolean).pop() ?? 'render'
  a.download = `${name}.scupe.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importRenderFromFile(file: File): Promise<RenderSnapshot> {
  const text = await file.text()
  const data = JSON.parse(text) as Record<string, unknown>
  if (data.version !== 1 || !data.nodes || !data.edges) {
    throw new Error('Invalid render file')
  }
  return data as unknown as RenderSnapshot
}

const STORAGE_KEY = 'scupetracer_workspace'
const MAX_STORED = 5

interface StoredWorkspace {
  projectPath: string
  lastSeen: string // ISO date
  state: WorkspaceState
}

export function saveWorkspace(state: WorkspaceState): void {
  try {
    const existing = loadAllWorkspaces()
    const updated: StoredWorkspace[] = [
      { projectPath: state.projectPath, lastSeen: new Date().toISOString(), state },
      ...existing.filter(w => w.projectPath !== state.projectPath),
    ].slice(0, MAX_STORED)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  } catch {
    // localStorage might be full or unavailable — fail silently
  }
}

export function loadLastWorkspace(): WorkspaceState | null {
  try {
    const stored = loadAllWorkspaces()
    return stored[0]?.state ?? null
  } catch {
    return null
  }
}

export function loadAllWorkspaces(): StoredWorkspace[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as StoredWorkspace[]) : []
  } catch {
    return []
  }
}

export function clearWorkspaces(): void {
  localStorage.removeItem(STORAGE_KEY)
}
