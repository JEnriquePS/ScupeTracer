import type { WorkspaceState, C4Level } from '../../core/types'
import type { C4Node, C4Edge } from '../visualization/types'

// --- Snapshot types ---

export interface LevelData {
  nodes: C4Node[]
  edges: C4Edge[]
  dsl: string
}

export type LevelCache = Partial<Record<C4Level, LevelData>>

/** v1: single-level snapshot (used by Option A multi-file import) */
export interface RenderSnapshot {
  version: 1
  projectPath: string
  exportedAt: string
  currentLevel: C4Level
  nodes: C4Node[]
  edges: C4Edge[]
  dsl: string
}

/** v2: all cached levels in one file (exported by the Export button) */
export interface RenderSnapshotV2 {
  version: 2
  projectPath: string
  exportedAt: string
  currentLevel: C4Level
  levels: LevelCache
}

// --- Export ---

export function exportRenderToFile(
  levelCache: LevelCache,
  currentLevel: C4Level,
  projectPath: string,
): void {
  const snapshot: RenderSnapshotV2 = {
    version: 2,
    projectPath,
    exportedAt: new Date().toISOString(),
    currentLevel,
    levels: levelCache,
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

// --- Import ---

/** Parse a v1 single-level .scupe.json (used in tab "Por niveles") */
export async function importV1File(file: File): Promise<RenderSnapshot> {
  const data = JSON.parse(await file.text()) as Record<string, unknown>
  if (data.version !== 1 || !data.nodes || !data.edges) {
    throw new Error(`"${file.name}" is not a valid v1 render file`)
  }
  return data as unknown as RenderSnapshot
}

/** Parse a v2 multi-level .scupe.json (used in tab "Archivo único") */
export async function importV2File(file: File): Promise<RenderSnapshotV2> {
  const data = JSON.parse(await file.text()) as Record<string, unknown>
  if (data.version !== 2 || !data.levels) {
    throw new Error(`"${file.name}" is not a valid v2 render file`)
  }
  return data as unknown as RenderSnapshotV2
}

// --- Workspace localStorage persistence ---

const STORAGE_KEY = 'scupetracer_workspace'
const MAX_STORED = 5

interface StoredWorkspace {
  projectPath: string
  lastSeen: string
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
