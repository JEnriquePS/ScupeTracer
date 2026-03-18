import { ChevronRight } from 'lucide-react'
import { C4Level } from '../../../core/types'

interface BreadcrumbProps {
  currentLevel: C4Level
  levelHistory: C4Level[]
  onNavigate: (index: number) => void
}

const LEVEL_NAMES: Record<C4Level, string> = {
  [C4Level.CONTEXT]: 'System Context',
  [C4Level.CONTAINER]: 'Containers',
  [C4Level.COMPONENT]: 'Components',
  [C4Level.CODE]: 'Code',
}

export function Breadcrumb({ currentLevel, levelHistory, onNavigate }: BreadcrumbProps) {
  if (levelHistory.length === 0) return null

  const allLevels = [...levelHistory, currentLevel]

  return (
    <nav aria-label="Architecture level navigation" className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
      {allLevels.map((level, index) => {
        const isLast = index === allLevels.length - 1
        return (
          <span key={index} className="flex items-center gap-1">
            {index > 0 && <ChevronRight className="w-3 h-3" aria-hidden="true" />}
            {isLast ? (
              <span className="text-[var(--color-text-secondary)] font-medium" aria-current="page">
                {LEVEL_NAMES[level]}
              </span>
            ) : (
              <button
                onClick={() => onNavigate(index)}
                className="hover:text-[var(--color-text-primary)] transition-colors duration-150 cursor-pointer underline-offset-2 hover:underline"
                aria-label={`Navigate back to ${LEVEL_NAMES[level]}`}
              >
                {LEVEL_NAMES[level]}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}
