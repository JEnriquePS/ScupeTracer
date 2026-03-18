import { useRef, useState, useEffect, useCallback } from 'react'
import { X, Upload } from 'lucide-react'
import { C4Level } from '../../../core/types'
import type { LevelCache, RenderSnapshot } from '../persistence'
import { importV1File, importV2File } from '../persistence'

interface ImportModalProps {
  isOpen: boolean
  onClose: () => void
  onLoad: (cache: LevelCache, projectPath: string) => void
}

type Tab = 'levels' | 'single'

const LEVEL_ROWS: { level: C4Level; label: string }[] = [
  { level: C4Level.CONTEXT,   label: 'L1 — System Context' },
  { level: C4Level.CONTAINER, label: 'L2 — Containers' },
  { level: C4Level.COMPONENT, label: 'L3 — Components' },
  { level: C4Level.CODE,      label: 'L4 — Code' },
]

export function ImportModal({ isOpen, onClose, onLoad }: ImportModalProps) {
  const [tab, setTab] = useState<Tab>('single')
  const [levelFiles, setLevelFiles] = useState<Partial<Record<C4Level, File>>>({})
  const [singleFile, setSingleFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(false)

  const levelInputRefs = useRef<Partial<Record<C4Level, HTMLInputElement | null>>>({})
  const singleInputRef = useRef<HTMLInputElement>(null)
  const firstFocusRef = useRef<HTMLButtonElement>(null)

  // Focus first element when modal opens; handle Escape
  useEffect(() => {
    if (!isOpen) return
    firstFocusRef.current?.focus()
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose])

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setLevelFiles({})
      setSingleFile(null)
      setErrors({})
      setIsLoading(false)
    }
  }, [isOpen])

  const levelFileCount = Object.keys(levelFiles).length

  const handleLevelFileChange = useCallback((level: C4Level, file: File | undefined) => {
    setLevelFiles(prev => {
      if (!file) {
        const next = { ...prev }
        delete next[level]
        return next
      }
      return { ...prev, [level]: file }
    })
    setErrors(prev => { const n = { ...prev }; delete n[String(level)]; return n })
  }, [])

  const handleLoadLevels = useCallback(async () => {
    if (levelFileCount === 0) {
      setErrors({ general: 'Select at least one level file.' })
      return
    }
    setIsLoading(true)
    const cache: LevelCache = {}
    const newErrors: Record<string, string> = {}
    let projectPath = ''

    for (const [levelStr, file] of Object.entries(levelFiles) as [string, File][]) {
      const level = Number(levelStr) as C4Level
      try {
        const snap = await importV1File(file)
        cache[level] = { nodes: snap.nodes, edges: snap.edges, dsl: snap.dsl }
        if (!projectPath) projectPath = snap.projectPath
      } catch (err: unknown) {
        newErrors[levelStr] = (err as Error).message
      }
    }

    setIsLoading(false)
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors)
      return
    }
    onLoad(cache, projectPath)
    onClose()
  }, [levelFiles, levelFileCount, onLoad, onClose])

  const handleLoadSingle = useCallback(async () => {
    if (!singleFile) {
      setErrors({ general: 'Select a .scupe.json file.' })
      return
    }
    setIsLoading(true)
    try {
      const snap = await importV2File(singleFile)
      onLoad(snap.levels, snap.projectPath)
      onClose()
    } catch (err: unknown) {
      setErrors({ general: (err as Error).message })
    } finally {
      setIsLoading(false)
    }
  }, [singleFile, onLoad, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/50"
      aria-modal="true"
      role="dialog"
      aria-label="Import render"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="z-40 w-full max-w-md rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-elevated)] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-border-default)]">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">Import render</h2>
          <button
            ref={firstFocusRef}
            onClick={onClose}
            className="rounded-md p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[var(--color-border-default)]">
          {([['single', 'Archivo único'], ['levels', 'Por niveles']] as [Tab, string][]).map(([t, label]) => (
            <button
              key={t}
              onClick={() => { setTab(t); setErrors({}) }}
              className={`flex-1 px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                tab === t
                  ? 'text-[var(--color-text-primary)] border-b-2 border-[var(--color-brand-primary)]'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="px-5 py-5 space-y-4">
          {errors.general && (
            <p className="text-xs text-red-500">{errors.general}</p>
          )}

          {tab === 'single' ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--color-text-muted)]">
                Selecciona un archivo <code className="font-mono">.scupe.json</code> v2 con todos los niveles.
              </p>
              <div className="flex items-center gap-3">
                <input
                  ref={singleInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={e => {
                    setSingleFile(e.target.files?.[0] ?? null)
                    setErrors({})
                  }}
                />
                <button
                  onClick={() => singleInputRef.current?.click()}
                  className="flex items-center gap-2 rounded-md px-3 py-2 text-xs border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Seleccionar archivo
                </button>
                {singleFile && (
                  <span className="text-xs text-[var(--color-text-secondary)] truncate max-w-[160px]">
                    {singleFile.name}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[var(--color-text-muted)]">
                Selecciona hasta 4 archivos <code className="font-mono">.scupe.json</code> v1, uno por nivel.
              </p>
              <div className="space-y-2">
                {LEVEL_ROWS.map(({ level, label }) => (
                  <div key={level} className="space-y-1">
                    <div className="flex items-center gap-3">
                      <span className="w-36 shrink-0 text-xs text-[var(--color-text-muted)]">{label}</span>
                      <input
                        ref={el => { levelInputRefs.current[level] = el }}
                        type="file"
                        accept=".json"
                        className="hidden"
                        onChange={e => handleLevelFileChange(level, e.target.files?.[0])}
                      />
                      <button
                        onClick={() => levelInputRefs.current[level]?.click()}
                        className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3" aria-hidden="true" />
                        {levelFiles[level] ? 'Cambiar' : 'Seleccionar'}
                      </button>
                      {levelFiles[level] && (
                        <span className="text-xs text-[var(--color-text-secondary)] truncate max-w-[120px]">
                          {(levelFiles[level] as File).name}
                        </span>
                      )}
                    </div>
                    {errors[String(level)] && (
                      <p className="text-xs text-red-500 pl-[9.5rem]">{errors[String(level)]}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-[var(--color-border-default)]">
          <button
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-xs border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={tab === 'single' ? handleLoadSingle : handleLoadLevels}
            disabled={isLoading}
            className="rounded-md px-3 py-1.5 text-xs font-medium bg-[var(--color-brand-primary)] text-white hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading
              ? 'Cargando…'
              : tab === 'levels'
                ? `Cargar${levelFileCount > 0 ? ` (${levelFileCount})` : ''}`
                : 'Cargar'}
          </button>
        </div>
      </div>
    </div>
  )
}
