import type { Node, Edge } from '@xyflow/react'
import type { C4ElementType, C4Level } from '../../core/types'

export interface C4NodeData extends Record<string, unknown> {
  label: string
  elementType: C4ElementType
  technology?: string
  description: string
  level: C4Level
  containerId?: string // for drill-down reference
}

export interface C4EdgeData extends Record<string, unknown> {
  label: string
  technology?: string
}

export type C4Node = Node<C4NodeData, 'c4'>
export type C4Edge = Edge<C4EdgeData>
