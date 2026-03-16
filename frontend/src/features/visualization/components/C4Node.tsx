import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { User, Server, Box, Puzzle } from 'lucide-react'
import { C4ElementType } from '../../../core/types'
import type { C4Node } from '../types'

const ELEMENT_CONFIG: Record<C4ElementType, {
  Icon: React.ComponentType<{ className?: string }>
  borderColor: string
  bgColor: string
  label: string
}> = {
  [C4ElementType.PERSON]: {
    Icon: User,
    borderColor: 'border-[var(--color-c4-person)]',
    bgColor: 'bg-[var(--color-surface-elevated)]',
    label: 'Person',
  },
  [C4ElementType.SOFTWARE_SYSTEM]: {
    Icon: Server,
    borderColor: 'border-[var(--color-c4-system)]',
    bgColor: 'bg-[var(--color-surface-elevated)]',
    label: 'Software System',
  },
  [C4ElementType.CONTAINER]: {
    Icon: Box,
    borderColor: 'border-[var(--color-c4-container)]',
    bgColor: 'bg-[var(--color-surface-elevated)]',
    label: 'Container',
  },
  [C4ElementType.COMPONENT]: {
    Icon: Puzzle,
    borderColor: 'border-[var(--color-c4-component)]',
    bgColor: 'bg-[var(--color-surface-elevated)]',
    label: 'Component',
  },
}

function C4NodeComponent({ data, selected }: NodeProps<C4Node>) {
  const config = ELEMENT_CONFIG[data.elementType] ?? ELEMENT_CONFIG[C4ElementType.SOFTWARE_SYSTEM]
  const { Icon, borderColor, bgColor, label } = config

  return (
    <div
      className={[
        'min-w-[160px] max-w-[200px] rounded-lg border-2 p-3 cursor-pointer',
        'transition-all duration-150',
        bgColor,
        borderColor,
        selected ? 'ring-2 ring-offset-1 ring-[var(--color-brand-primary)] ring-offset-[var(--color-surface-base)]' : '',
      ].join(' ')}
      role="button"
      aria-label={`${data.elementType}: ${data.label}`}
    >
      <Handle type="target" position={Position.Top} className="opacity-0 hover:opacity-100 transition-opacity" />

      <div className="flex items-start gap-2">
        <Icon className="w-4 h-4 mt-0.5 shrink-0 text-[var(--color-text-secondary)]" />
        <div className="min-w-0">
          <p className="text-xs text-[var(--color-text-muted)] mb-0.5">{`«${label}»`}</p>
          <p className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
            {data.label}
          </p>
          {data.technology && (
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5 truncate">
              [{data.technology}]
            </p>
          )}
          {data.description && (
            <p className="text-xs text-[var(--color-text-secondary)] mt-1 line-clamp-2">
              {data.description}
            </p>
          )}
        </div>
      </div>

      <Handle type="source" position={Position.Bottom} className="opacity-0 hover:opacity-100 transition-opacity" />
    </div>
  )
}

export const C4NodeComponent_memoized = memo(C4NodeComponent)
export { C4NodeComponent_memoized as C4NodeComponent }
