import { useState, useCallback } from 'react'
import { ArrowLeft, Play, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useNodesState, useEdgesState } from '@xyflow/react'
import { parseDSL } from '../features/visualization/api'
import { Canvas } from '../features/workspace/components/Canvas'
import { applyDagreLayout } from '../features/visualization/layoutEngine'
import { C4Level } from '../core/types'
import type { C4Node, C4Edge } from '../features/visualization/types'

const SCUPETRACER_DSL = `workspace "ScupeTracer" "Local-first C4 architecture reverse engineering tool" {
  model {
    developer = person "Developer" "Analyzes and visualizes project architecture"

    scupetracer = softwareSystem "ScupeTracer" "Generates interactive C4 diagrams from local codebases" {
      frontend = container "Frontend" "React SPA for project selection and diagram visualization" "React/TypeScript"
      backend = container "Backend" "REST API that orchestrates scanning and LLM inference" "Python/FastAPI"
      ollama = container "Ollama" "Local LLM inference server running coding models" "Ollama"

      frontend -> backend "Uploads selected files, requests diagram generation" "HTTP/SSE"
      backend -> ollama "Sends skeleton prompt, streams DSL tokens" "HTTP/JSON"
    }

    developer -> frontend "Selects project folder, browses C4 diagram" "HTTPS"
  }
}`

interface DSLEditorPageProps {
  onBack: () => void
}

export function DSLEditorPage({ onBack }: DSLEditorPageProps) {
  const [dsl, setDsl] = useState(SCUPETRACER_DSL)
  const [level, setLevel] = useState<C4Level>(C4Level.CONTEXT)
  const [isLoading, setIsLoading] = useState(false)
  const [nodes, setNodes, onNodesChange] = useNodesState<C4Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<C4Edge>([])
  const hasCanvas = nodes.length > 0

  const handleRender = useCallback(async () => {
    setIsLoading(true)
    try {
      const response = await parseDSL({ dsl, level })
      const direction = level === C4Level.COMPONENT ? 'LR' : 'TB'
      const { nodes: laid, edges: laidEdges } = applyDagreLayout(response.nodes, response.edges, direction)
      setNodes(laid)
      setEdges(laidEdges)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } }; message?: string }
      toast.error(e.response?.data?.detail ?? e.message ?? 'Failed to parse DSL')
    } finally {
      setIsLoading(false)
    }
  }, [dsl, level, setNodes, setEdges])

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[var(--color-surface-base)]">
      <header className="shrink-0 border-b border-[var(--color-border-default)] px-4 py-2.5 flex items-center gap-4">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer min-h-[32px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back
        </button>
        <span className="font-bold text-sm tracking-tight text-[var(--color-text-primary)]">
          DSL Editor
        </span>
        <div className="flex items-center gap-2 ml-auto">
          <select
            value={level}
            onChange={e => setLevel(Number(e.target.value) as C4Level)}
            className="text-xs rounded-md border border-[var(--color-border-default)] bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] px-2 py-1.5 min-h-[32px] cursor-pointer"
          >
            <option value={C4Level.CONTEXT}>Level 1 – Context</option>
            <option value={C4Level.CONTAINER}>Level 2 – Containers</option>
            <option value={C4Level.COMPONENT}>Level 3 – Components</option>
          </select>
          <button
            onClick={handleRender}
            disabled={isLoading || !dsl.trim()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-[var(--color-brand-primary)] text-white font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer min-h-[32px]"
          >
            {isLoading
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Rendering…</>
              : <><Play className="w-3.5 h-3.5" aria-hidden="true" /> Render</>}
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-hidden flex">
        {/* DSL editor panel */}
        <div className="w-96 shrink-0 border-r border-[var(--color-border-default)] flex flex-col">
          <div className="px-3 py-2 border-b border-[var(--color-border-default)]">
            <span className="text-xs text-[var(--color-text-muted)] font-mono">Structurizr DSL</span>
          </div>
          <textarea
            value={dsl}
            onChange={e => setDsl(e.target.value)}
            spellCheck={false}
            className="flex-1 resize-none p-3 text-xs font-mono bg-[var(--color-surface-base)] text-[var(--color-text-secondary)] outline-none leading-relaxed"
            aria-label="Structurizr DSL input"
          />
        </div>

        {/* Canvas panel */}
        <div className="flex-1 overflow-hidden">
          {hasCanvas ? (
            <Canvas
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeDoubleClick={() => {}}
              levelLabel="DSL Preview"
            />
          ) : (
            <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-muted)]">
              Paste or edit a Structurizr DSL and press Render
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
