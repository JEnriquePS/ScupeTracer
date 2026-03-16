import { useEffect, useState } from 'react'
import { Wifi, WifiOff, Loader2 } from 'lucide-react'
import { getHealth, type HealthStatus } from './api'

export function HealthIndicator() {
  const [health, setHealth] = useState<HealthStatus | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function check() {
      try {
        const result = await getHealth()
        if (!cancelled) {
          setHealth(result)
          setLoading(false)
        }
      } catch {
        if (!cancelled) {
          setHealth({ status: 'error', ollama: 'disconnected', model: '' })
          setLoading(false)
        }
      }
    }

    check()
    const interval = setInterval(check, 30_000) // re-check every 30s
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  if (loading) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]" aria-label="Checking Ollama status">
        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
      </div>
    )
  }

  const connected = health?.ollama === 'connected'

  return (
    <div
      className={`flex items-center gap-1.5 text-xs ${connected ? 'text-[var(--color-success)]' : 'text-[var(--color-error)]'}`}
      aria-label={`Ollama: ${connected ? 'connected' : 'disconnected'}`}
      title={connected ? `Ollama connected — ${health?.model}` : 'Ollama not reachable. Run: ollama serve'}
    >
      {connected ? (
        <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      {!connected && <span className="hidden sm:inline">Ollama offline</span>}
    </div>
  )
}
