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
import type { RenderSnapshot } from './persistence'

interface UseWorkspaceReturn {
  nodes: C4Node[]
  edges: C4Edge[]
  onNodesChange: ReturnType<typeof useNodesState>[2]
  onEdgesChange: ReturnType<typeof useEdgesState>[2]
  workspaceState: WorkspaceState | null
  isLoading: boolean
  streamingContent: string
  currentDsl: string
  initializeWorkspace: (projectPath: string, skeleton: Parameters<typeof spitArchitectureStream>[0]['skeleton']) => Promise<void>
  requestDrillDown: (containerId: string) => Promise<void>
  navigateBack: () => void
  navigateTo: (index: number) => void
  loadRender: (snapshot: RenderSnapshot) => void
  levelLabel: string
  selectedModel: string
  setSelectedModel: (model: string) => void
}

const LEVEL_LABELS: Record<C4Level, string> = {
  [C4Level.CONTEXT]: 'Level 1: System Context',
  [C4Level.CONTAINER]: 'Level 2: Containers',
  [C4Level.COMPONENT]: 'Level 3: Components',
}

export function useWorkspace(): UseWorkspaceReturn {
  const [nodes, setNodes, onNodesChange] = useNodesState<C4Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<C4Edge>([])
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [levelHistory, setLevelHistory] = useState<C4Level[]>([])
  const [selectedModel, setSelectedModel] = useState<string>('')
  const [currentDsl, setCurrentDsl] = useState('')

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
    const direction = level === C4Level.COMPONENT ? 'LR' : 'TB'
    const { nodes: layoutedNodes, edges: layoutedEdges } = applyDagreLayout(
      response.nodes,
      response.edges,
      direction
    )
    setNodes(layoutedNodes)
    setEdges(layoutedEdges)
    setCurrentDsl(response.dsl)
  }, [setNodes, setEdges])

  const initializeWorkspace = useCallback(async (
    projectPath: string,
    skeleton: Parameters<typeof spitArchitectureStream>[0]['skeleton']
  ) => {
    setIsLoading(true)
    setStreamingContent('')
    setLevelHistory([])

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
    setIsLoading(true)

    try {
      const response = await drillDown({
        workspaceId: workspaceState.projectPath,
        containerId,
        model: selectedModel || undefined,
      })
      const nextLevel = workspaceState.currentLevel === C4Level.CONTEXT
        ? C4Level.CONTAINER
        : C4Level.COMPONENT

      applyResponse(response, nextLevel)
      setLevelHistory(prev => [...prev, workspaceState.currentLevel])
      setWorkspaceState(prev => prev ? {
        ...prev,
        currentLevel: nextLevel,
        levelHistory: [...prev.levelHistory, prev.currentLevel],
      } : prev)
    } catch (err: unknown) {
      const apiErr = err as { message?: string }
      toast.error(apiErr.message ?? 'Failed to drill down into component.')
    } finally {
      setIsLoading(false)
    }
  }, [workspaceState, applyResponse, selectedModel])

  const navigateBack = useCallback(() => {
    // TODO in Phase 6: restore previous level's nodes from history cache
    setLevelHistory(prev => prev.slice(0, -1))
    setWorkspaceState(prev => {
      if (!prev || prev.levelHistory.length === 0) return prev
      const previousLevel = prev.levelHistory[prev.levelHistory.length - 1]
      return {
        ...prev,
        currentLevel: previousLevel,
        levelHistory: prev.levelHistory.slice(0, -1),
      }
    })
  }, [])

  const navigateTo = useCallback((index: number) => {
    // index = position in allLevels array (levelHistory + current)
    setWorkspaceState(prev => {
      if (!prev) return prev
      const allLevels = [...prev.levelHistory, prev.currentLevel]
      if (index >= allLevels.length - 1) return prev // already at target
      const targetLevel = allLevels[index]
      return {
        ...prev,
        currentLevel: targetLevel,
        levelHistory: allLevels.slice(0, index),
      }
    })
  }, [])

  const loadRender = useCallback((snapshot: RenderSnapshot) => {
    const direction = snapshot.currentLevel === C4Level.COMPONENT ? 'LR' : 'TB'
    const { nodes: laid, edges: laidEdges } = applyDagreLayout(
      snapshot.nodes,
      snapshot.edges,
      direction,
    )
    setNodes(laid)
    setEdges(laidEdges)
    setCurrentDsl(snapshot.dsl)
    setWorkspaceState({
      projectPath: snapshot.projectPath,
      currentLevel: snapshot.currentLevel,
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
    initializeWorkspace,
    requestDrillDown,
    navigateBack,
    navigateTo,
    loadRender,
    levelLabel,
    selectedModel,
    setSelectedModel,
  }
}
