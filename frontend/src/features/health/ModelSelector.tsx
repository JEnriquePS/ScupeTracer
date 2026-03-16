import { useEffect, useState } from 'react'
import { Cpu } from 'lucide-react'
import { getAvailableModels } from './api'

interface ModelSelectorProps {
  selectedModel: string
  onChange: (model: string) => void
}

export function ModelSelector({ selectedModel, onChange }: ModelSelectorProps) {
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getAvailableModels()
      .then((fetched) => {
        setModels(fetched)
        // Initialize selectedModel to first available model if not yet set
        if (fetched.length > 0 && !selectedModel) {
          onChange(fetched[0])
        }
      })
      .catch(() => setModels([]))
      .finally(() => setLoading(false))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || models.length === 0) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
        <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">{loading ? '...' : 'No models'}</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <Cpu className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" aria-hidden="true" />
      <select
        value={selectedModel}
        onChange={(e) => onChange(e.target.value)}
        className={[
          'rounded-md border px-2 py-1 text-xs',
          'bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)]',
          'border-[var(--color-border-default)]',
          'focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]',
          'cursor-pointer',
        ].join(' ')}
        aria-label="Select Ollama model"
        title="Select the local AI model to use for architecture generation"
      >
        {models.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>
    </div>
  )
}
