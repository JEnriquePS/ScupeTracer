import { useCallback } from 'react'
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  BackgroundVariant,
  type NodeTypes,
  type NodeMouseHandler,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { C4NodeComponent } from '../../visualization/components/C4Node'
import type { C4Node, C4Edge } from '../../visualization/types'

// nodeTypes MUST be defined outside component to avoid re-renders
const nodeTypes: NodeTypes = {
  c4: C4NodeComponent,
}

interface CanvasProps {
  nodes: C4Node[]
  edges: C4Edge[]
  onNodesChange: Parameters<typeof ReactFlow>[0]['onNodesChange']
  onEdgesChange: Parameters<typeof ReactFlow>[0]['onEdgesChange']
  onNodeDoubleClick: (nodeId: string) => void
  levelLabel: string
}

export function Canvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onNodeDoubleClick,
  levelLabel,
}: CanvasProps) {
  const handleNodeDoubleClick: NodeMouseHandler<C4Node> = useCallback(
    (_event, node) => {
      onNodeDoubleClick(node.id)
    },
    [onNodeDoubleClick]
  )

  return (
    <div className="w-full h-full relative" role="region" aria-label="Architecture canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDoubleClick={handleNodeDoubleClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2, duration: 300 }}
        minZoom={0.1}
        maxZoom={2}
        attributionPosition="bottom-left"
        colorMode="dark"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="var(--color-border-subtle)"
        />
        <Controls
          showInteractive={false}
          className="bg-[var(--color-surface-elevated)] border-[var(--color-border-default)] rounded-lg"
        />
        <MiniMap
          nodeColor="var(--color-brand-secondary)"
          maskColor="rgba(0,0,0,0.4)"
          className="bg-[var(--color-surface-elevated)] border-[var(--color-border-default)] rounded-lg"
        />

        {/* Level badge */}
        <div className="absolute top-3 left-3 z-10 rounded-md bg-[var(--color-surface-elevated)] border border-[var(--color-border-default)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]">
          {levelLabel}
        </div>
      </ReactFlow>
    </div>
  )
}
