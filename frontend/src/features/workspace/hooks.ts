import { useState, useCallback, useEffect } from 'react'
import { toast } from 'sonner'
import { useNodesState, useEdgesState } from '@xyflow/react'
import { C4Level } from '../../core/types'
import type { WorkspaceState } from '../../core/types'
import type { C4Node, C4Edge } from '../visualization/types'
import { applyDagreLayout } from '../visualization/layoutEngine'
import { spitArchitectureStream, drillDown } from '../visualization/api'
import type { SpitResponse } from '../visualization/api'
import { saveWorkspace, loadLastWorkspace } from './persistence'
import type { LevelCache } from './persistence'

interface UseWorkspaceReturn {
  nodes: C4Node[]
  edges: C4Edge[]
  onNodesChange: ReturnType<typeof useNodesState>[2]
  onEdgesChange: ReturnType<typeof useEdgesState>[2]
  workspaceState: WorkspaceState | null
  isLoading: boolean
  streamingContent: string
  currentDsl: string
  levelCache: LevelCache
  initializeWorkspace: (projectPath: string, skeleton: Parameters<typeof spitArchitectureStream>[0]['skeleton']) => Promise<void>
  requestDrillDown: (containerId: string) => Promise<void>
  navigateBack: () => void
  navigateTo: (index: number) => void
  loadLevelCache: (cache: LevelCache, projectPath: string) => void
  levelLabel: string
  selectedModel: string
  setSelectedModel: (model: string) => void
}

const LEVEL_LABELS: Record<C4Level, string> = {
  [C4Level.CONTEXT]: 'Level 1: System Context',
  [C4Level.CONTAINER]: 'Level 2: Containers',
  [C4Level.COMPONENT]: 'Level 3: Components',
  [C4Level.CODE]: 'Level 4: Code',
}

const LAYOUT_DIRECTION: Record<C4Level, 'TB' | 'LR'> = {
  [C4Level.CONTEXT]: 'TB',
  [C4Level.CONTAINER]: 'TB',
  [C4Level.COMPONENT]: 'LR',
  [C4Level.CODE]: 'LR',
}

const NEXT_LEVEL: Partial<Record<C4Level, C4Level>> = {
  [C4Level.CONTEXT]: C4Level.CONTAINER,
  [C4Level.CONTAINER]: C4Level.COMPONENT,
  [C4Level.COMPONENT]: C4Level.CODE,
}

function layoutLevel(
  data: { nodes: C4Node[]; edges: C4Edge[] },
  level: C4Level,
) {
  return applyDagreLayout(data.nodes, data.edges, LAYOUT_DIRECTION[level])
}

export function useWorkspace(): UseWorkspaceReturn {
  const [nodes, setNodes, onNodesChange] = useNodesState<C4Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<C4Edge>([])
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [currentDsl, setCurrentDsl] = useState('')
  const [levelCache, setLevelCache] = useState<LevelCache>({})

  // Restore last workspace from localStorage on mount
  useEffect(() => {
    const last = loadLastWorkspace()
    if (last) {
      setWorkspaceState(last)
    }
  }, [])

  // Persist workspace state whenever it changes
  useEffect(() => {
    if (workspaceState) {
      saveWorkspace(workspaceState)
    }
  }, [workspaceState])

  const applyResponse = useCallback((response: SpitResponse, level: C4Level) => {
    const { nodes: laid, edges: laidEdges } = layoutLevel(response, level)
    setNodes(laid)
    setEdges(laidEdges)
    setCurrentDsl(response.dsl)
    setLevelCache(prev => ({
      ...prev,
      [level]: { nodes: response.nodes, edges: response.edges, dsl: response.dsl },
    }))
  }, [setNodes, setEdges])

  const initializeWorkspace = useCallback(async (
    projectPath: string,
    skeleton: Parameters<typeof spitArchitectureStream>[0]['skeleton']
  ) => {
    setIsLoading(true)
    setStreamingContent('')
    setLevelCache({})

    try {
      const response = await spitArchitectureStream(
        { skeleton, level: C4Level.CONTEXT, model: selectedModel || undefined },
        (token) => setStreamingContent(prev => prev + token),
      )
      applyResponse(response, C4Level.CONTEXT)
      setWorkspaceState({
        projectPath,
        currentLevel: C4Level.CONTEXT,
        levelHistory: [],
        model: null,
      })
    } catch (err: unknown) {
      const apiErr = err as { message?: string }
      toast.error(apiErr.message ?? 'Failed to generate architecture. Is Ollama running?')
    } finally {
      setIsLoading(false)
      setStreamingContent('')
    }
  }, [applyResponse, selectedModel])

  const requestDrillDown = useCallback(async (containerId: string) => {
    if (!workspaceState) return
    const nextLevel = NEXT_LEVEL[workspaceState.currentLevel]
    if (!nextLevel) return // already at deepest level

    const advanceLevel = () => {
      setWorkspaceState(prev => prev ? {
        ...prev,
        currentLevel: nextLevel,
        levelHistory: [...prev.levelHistory, prev.currentLevel],
      } : prev)
    }

    // Cache hit — restore instantly without calling backend
    const cached = levelCache[nextLevel]
    if (cached) {
      const { nodes: laid, edges: laidEdges } = layoutLevel(cached, nextLevel)
      setNodes(laid)
      setEdges(laidEdges)
      setCurrentDsl(cached.dsl)
      advanceLevel()
      return
    }

    // Cache miss — call backend
    setIsLoading(true)
    try {
      const response = await drillDown({
        workspaceId: workspaceState.projectPath,
        containerId,
        currentLevel: workspaceState.currentLevel,
        model: selectedModel || undefined,
      })
      applyResponse(response, nextLevel)
      advanceLevel()
    } catch (err: unknown) {
      const apiErr = err as { message?: string }
      toast.error(apiErr.message ?? 'Failed to drill down into component.')
    } finally {
      setIsLoading(false)
    }
  }, [workspaceState, levelCache, applyResponse, selectedModel, setNodes, setEdges])

  const navigateBack = useCallback(() => {
    if (!workspaceState || workspaceState.levelHistory.length === 0) return
    const previousLevel = workspaceState.levelHistory.at(-1)!
    const cached = levelCache[previousLevel]
    if (cached) {
      const { nodes: laid, edges: laidEdges } = layoutLevel(cached, previousLevel)
      setNodes(laid)
      setEdges(laidEdges)
      setCurrentDsl(cached.dsl)
    }
    setWorkspaceState(prev => {
      if (!prev || prev.levelHistory.length === 0) return prev
      return {
        ...prev,
        currentLevel: previousLevel,
        levelHistory: prev.levelHistory.slice(0, -1),
      }
    })
  }, [workspaceState, levelCache, setNodes, setEdges])

  const navigateTo = useCallback((index: number) => {
    setWorkspaceState(prev => {
      if (!prev) return prev
      const allLevels = [...prev.levelHistory, prev.currentLevel]
      if (index >= allLevels.length - 1) return prev
      const targetLevel = allLevels[index]
      const cached = levelCache[targetLevel]
      if (cached) {
        const { nodes: laid, edges: laidEdges } = layoutLevel(cached, targetLevel)
        setNodes(laid)
        setEdges(laidEdges)
        setCurrentDsl(cached.dsl)
      }
      return {
        ...prev,
        currentLevel: targetLevel,
        levelHistory: allLevels.slice(0, index),
      }
    })
  }, [levelCache, setNodes, setEdges])

  const loadLevelCache = useCallback((cache: LevelCache, projectPath: string) => {
    const firstLevel = Math.min(...Object.keys(cache).map(Number)) as C4Level
    const first = cache[firstLevel]!
    const { nodes: laid, edges: laidEdges } = layoutLevel(first, firstLevel)
    setNodes(laid)
    setEdges(laidEdges)
    setCurrentDsl(first.dsl)
    setLevelCache(cache)
    setWorkspaceState({
      projectPath,
      currentLevel: firstLevel,
      levelHistory: [],
      model: null,
    })
  }, [setNodes, setEdges])

  const currentLevel = workspaceState?.currentLevel ?? C4Level.CONTEXT
  const levelLabel = LEVEL_LABELS[currentLevel]

  return {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    workspaceState,
    isLoading,
    streamingContent,
    currentDsl,
    levelCache,
    initializeWorkspace,
    requestDrillDown,
    navigateBack,
    navigateTo,
    loadLevelCache,
    levelLabel,
    selectedModel,
    setSelectedModel,
  }
}
