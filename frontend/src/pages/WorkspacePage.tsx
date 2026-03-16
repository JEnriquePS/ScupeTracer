import { useCallback, useEffect, useRef } from 'react'
import { Loader2, ArrowLeft, Code2, Upload, Download } from 'lucide-react'
import { toast } from 'sonner'
import { exportRenderToFile, importRenderFromFile } from '../features/workspace/persistence'
import { Canvas } from '../features/workspace/components/Canvas'
import { Breadcrumb } from '../features/workspace/components/Breadcrumb'
import { FolderSelector } from '../features/discovery/components/FolderSelector'
import { HealthIndicator } from '../features/health/HealthIndicator'
import { ModelSelector } from '../features/health/ModelSelector'
import { useWorkspace } from '../features/workspace/hooks'
import type { ScanResponse } from '../features/discovery/api'

function StreamingPreview({ content }: { content: string }) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [content])

  return (
    <div
      className="w-full max-w-2xl rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-elevated)] overflow-hidden"
      aria-live="polite"
      aria-label="LLM output stream"
    >
      <div className="px-3 py-1.5 border-b border-[var(--color-border-default)] flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-[var(--color-brand-primary)] animate-pulse" aria-hidden="true" />
        <span className="text-xs text-[var(--color-text-muted)] font-mono">Structurizr DSL</span>
      </div>
      <pre className="p-4 text-xs font-mono text-[var(--color-text-secondary)] overflow-y-auto max-h-64 whitespace-pre-wrap leading-relaxed">
        {content}
        <div ref={bottomRef} />
      </pre>
    </div>
  )
}

interface WorkspacePageProps {
  onOpenDSLEditor: () => void
}

export function WorkspacePage({ onOpenDSLEditor }: WorkspacePageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const {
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
  } = useWorkspace()

  const handleExport = useCallback(() => {
    if (!workspaceState) return
    exportRenderToFile(nodes, edges, currentDsl, workspaceState.currentLevel, workspaceState.projectPath)
  }, [nodes, edges, currentDsl, workspaceState])

  const handleImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const snapshot = await importRenderFromFile(file)
      loadRender(snapshot)
      toast.success('Render imported successfully')
    } catch {
      toast.error('Failed to import render file')
    } finally {
      e.target.value = ''
    }
  }, [loadRender])

  const handleScanComplete = useCallback(async (result: ScanResponse) => {
    await initializeWorkspace(result.file_tree.root_path, result.skeleton)
  }, [initializeWorkspace])

  const hasCanvas = nodes.length > 0
  const showBackButton = (workspaceState?.levelHistory?.length ?? 0) > 0

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-[var(--color-surface-base)]">
      {/* Header */}
      <header className="shrink-0 border-b border-[var(--color-border-default)] px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-bold text-sm tracking-tight text-[var(--color-text-primary)] shrink-0">
            ScupeTracer
          </span>
          {workspaceState && (
            <Breadcrumb
              currentLevel={workspaceState.currentLevel}
              levelHistory={workspaceState.levelHistory}
              onNavigate={navigateTo}
            />
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            className="hidden"
            aria-hidden="true"
            onChange={handleImportFile}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer min-h-[32px]"
            aria-label="Import render from file"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            Import
          </button>
          {hasCanvas && (
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer min-h-[32px]"
              aria-label="Export render to file"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export
            </button>
          )}
          <ModelSelector selectedModel={selectedModel} onChange={setSelectedModel} />
          <HealthIndicator />
          <button
            onClick={onOpenDSLEditor}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer min-h-[32px]"
            aria-label="Open DSL Editor"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            DSL
          </button>
          {showBackButton && (
            <button
              onClick={navigateBack}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors duration-150 cursor-pointer min-h-[32px]"
              aria-label="Go back to previous level"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </button>
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 overflow-hidden">
        {!hasCanvas && !isLoading ? (
          <div className="flex flex-col items-center justify-center h-full gap-8 px-6">
            <div className="text-center max-w-md">
              <h1 className="text-2xl font-bold text-[var(--color-text-primary)] mb-2">
                Visualize Your Architecture
              </h1>
              <p className="text-[var(--color-text-secondary)] text-sm leading-relaxed">
                Select a local project directory. ScupeTracer will analyze it and generate
                an interactive C4 architecture diagram using a local AI model.
              </p>
              <p className="text-[var(--color-text-muted)] text-xs mt-2">
                Double-click any container node to drill down into its components.
              </p>
            </div>
            <FolderSelector onScanComplete={handleScanComplete} />
          </div>
        ) : isLoading ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 px-6">
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--color-brand-primary)]" aria-hidden="true" />
              <p className="text-sm text-[var(--color-text-secondary)]" aria-live="polite">
                Generating architecture{selectedModel ? ` with ${selectedModel}` : ''}…
              </p>
            </div>
            {streamingContent ? (
              <StreamingPreview content={streamingContent} />
            ) : (
              <p className="text-xs text-[var(--color-text-muted)]">
                This may take 20–60 seconds on first run
              </p>
            )}
          </div>
        ) : (
          <Canvas
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDoubleClick={requestDrillDown}
            levelLabel={levelLabel}
          />
        )}
      </main>
    </div>
  )
}
