import { useState, useMemo } from 'react'
import { Folder, FolderOpen, File, ChevronRight, ChevronDown } from 'lucide-react'
import type { FsNode, DirNode, FileNode } from '../types'

function getAllFilePaths(nodes: FsNode[]): string[] {
  const paths: string[] = []
  for (const node of nodes) {
    if (node.type === 'file') paths.push(node.path)
    else paths.push(...getAllFilePaths(node.children))
  }
  return paths
}

// ── Dir row ────────────────────────────────────────────────────────────────

interface DirItemProps {
  node: DirNode
  selectedPaths: Set<string>
  onToggleDir: (paths: string[], checked: boolean) => void
  onToggleFile: (path: string, checked: boolean) => void
  depth: number
}

function DirItem({ node, selectedPaths, onToggleDir, onToggleFile, depth }: DirItemProps) {
  const [expanded, setExpanded] = useState(depth < 2)
  const filePaths = useMemo(() => getAllFilePaths(node.children), [node.children])
  const selectedCount = filePaths.filter(p => selectedPaths.has(p)).length
  const checked = filePaths.length > 0 && selectedCount === filePaths.length
  const indeterminate = selectedCount > 0 && selectedCount < filePaths.length

  return (
    <div>
      <div
        className="flex items-center gap-1.5 py-0.5 px-1 rounded hover:bg-[var(--color-surface-base)] select-none"
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
      >
        <button
          onClick={() => setExpanded(e => !e)}
          className="shrink-0 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] cursor-pointer"
          aria-label={expanded ? 'Collapse' : 'Expand'}
          tabIndex={-1}
        >
          {expanded
            ? <ChevronDown className="w-3.5 h-3.5" aria-hidden />
            : <ChevronRight className="w-3.5 h-3.5" aria-hidden />}
        </button>

        <input
          type="checkbox"
          checked={checked}
          ref={el => { if (el) el.indeterminate = indeterminate }}
          onChange={e => onToggleDir(filePaths, e.target.checked)}
          className="w-3.5 h-3.5 accent-[var(--color-brand-primary)] cursor-pointer"
          aria-label={`Select all in ${node.name}`}
        />

        <button
          onClick={() => setExpanded(e => !e)}
          className="flex items-center gap-1.5 min-w-0 cursor-pointer"
          tabIndex={-1}
        >
          {expanded
            ? <FolderOpen className="w-3.5 h-3.5 text-[var(--color-brand-primary)] shrink-0" aria-hidden />
            : <Folder className="w-3.5 h-3.5 text-[var(--color-brand-primary)] shrink-0" aria-hidden />}
          <span className="text-xs text-[var(--color-text-secondary)] truncate">{node.name}</span>
        </button>

        {selectedCount > 0 && (
          <span className="text-xs text-[var(--color-text-muted)] ml-auto shrink-0 pl-2">
            {selectedCount}/{filePaths.length}
          </span>
        )}
      </div>

      {expanded && (
        <div>
          {node.children.map(child =>
            child.type === 'directory' ? (
              <DirItem
                key={child.path}
                node={child}
                selectedPaths={selectedPaths}
                onToggleDir={onToggleDir}
                onToggleFile={onToggleFile}
                depth={depth + 1}
              />
            ) : (
              <FileItem
                key={child.path}
                node={child}
                selected={selectedPaths.has(child.path)}
                onToggle={onToggleFile}
                depth={depth + 1}
              />
            )
          )}
        </div>
      )}
    </div>
  )
}

// ── File row ───────────────────────────────────────────────────────────────

interface FileItemProps {
  node: FileNode
  selected: boolean
  onToggle: (path: string, checked: boolean) => void
  depth: number
}

function FileItem({ node, selected, onToggle, depth }: FileItemProps) {
  return (
    <label
      className="flex items-center gap-1.5 py-0.5 px-1 rounded hover:bg-[var(--color-surface-base)] cursor-pointer select-none"
      style={{ paddingLeft: `${depth * 16 + 4 + 22}px` }}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={e => onToggle(node.path, e.target.checked)}
        className="w-3.5 h-3.5 accent-[var(--color-brand-primary)]"
      />
      <File className="w-3.5 h-3.5 text-[var(--color-text-muted)] shrink-0" aria-hidden />
      <span className="text-xs text-[var(--color-text-secondary)] truncate">{node.name}</span>
    </label>
  )
}

// ── Public component ───────────────────────────────────────────────────────

interface TreeBrowserProps {
  rootName: string
  tree: FsNode[]
  onConfirm: (selectedPaths: Set<string>) => void
  onCancel: () => void
}

export function TreeBrowser({ rootName, tree, onConfirm, onCancel }: TreeBrowserProps) {
  const allFilePaths = useMemo(() => getAllFilePaths(tree), [tree])
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set(allFilePaths))

  const selectedCount = selectedPaths.size
  const allChecked = selectedCount === allFilePaths.length
  const someChecked = selectedCount > 0 && !allChecked

  function toggleDir(paths: string[], checked: boolean) {
    setSelectedPaths(prev => {
      const next = new Set(prev)
      paths.forEach(p => (checked ? next.add(p) : next.delete(p)))
      return next
    })
  }

  function toggleFile(path: string, checked: boolean) {
    setSelectedPaths(prev => {
      const next = new Set(prev)
      checked ? next.add(path) : next.delete(path)
      return next
    })
  }

  return (
    <div className="w-full max-w-lg flex flex-col gap-3">
      {/* Header row — select all */}
      <div className="flex items-center justify-between px-1">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={allChecked}
            ref={el => { if (el) el.indeterminate = someChecked }}
            onChange={e => toggleDir(allFilePaths, e.target.checked)}
            className="w-3.5 h-3.5 accent-[var(--color-brand-primary)]"
            aria-label="Select all files"
          />
          <Folder className="w-3.5 h-3.5 text-[var(--color-brand-primary)]" aria-hidden />
          <span className="text-sm font-medium text-[var(--color-text-primary)]">{rootName}</span>
        </label>
        <span className="text-xs text-[var(--color-text-muted)]">
          {selectedCount} / {allFilePaths.length} archivos
        </span>
      </div>

      {/* Tree */}
      <div className="border border-[var(--color-border-default)] rounded-lg bg-[var(--color-surface-elevated)] overflow-y-auto max-h-72 p-1">
        {tree.length === 0 ? (
          <p className="text-xs text-[var(--color-text-muted)] text-center py-6">
            No se encontraron archivos de código fuente
          </p>
        ) : (
          tree.map(node =>
            node.type === 'directory' ? (
              <DirItem
                key={node.path}
                node={node}
                selectedPaths={selectedPaths}
                onToggleDir={toggleDir}
                onToggleFile={toggleFile}
                depth={0}
              />
            ) : (
              <FileItem
                key={node.path}
                node={node}
                selected={selectedPaths.has(node.path)}
                onToggle={toggleFile}
                depth={0}
              />
            )
          )
        )}
      </div>

      {/* Actions */}
      <div className="flex gap-2 justify-end">
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-xs rounded-md border border-[var(--color-border-default)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer min-h-[32px]"
        >
          Volver
        </button>
        <button
          onClick={() => onConfirm(selectedPaths)}
          disabled={selectedCount === 0}
          className="px-4 py-1.5 text-xs rounded-md bg-[var(--color-brand-primary)] text-white font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer min-h-[32px]"
        >
          Analizar{selectedCount > 0 ? ` (${selectedCount})` : ''}
        </button>
      </div>
    </div>
  )
}
