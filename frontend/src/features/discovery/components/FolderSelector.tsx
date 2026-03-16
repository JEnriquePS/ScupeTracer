import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { FolderOpen, Loader2 } from 'lucide-react'
import { scanFromBrowser, type BrowserFile, type ScanResponse } from '../api'
import { TreeBrowser } from './TreeBrowser'
import type { FsNode, DirNode, FileNode } from '../types'

// ── Constants ──────────────────────────────────────────────────────────────

const INCLUDE_EXTENSIONS = new Set([
  '.py', '.ts', '.tsx', '.js', '.jsx', '.go', '.rs', '.java', '.cs', '.rb', '.kt', '.swift',
])
const INCLUDE_NAMES = new Set([
  'package.json', 'pyproject.toml', 'requirements.txt',
  'docker-compose.yml', 'docker-compose.yaml', 'Cargo.toml', 'go.mod',
])
const IGNORE_SEGMENTS = new Set([
  'node_modules', '.git', '__pycache__', '.venv', 'venv', 'dist', 'build',
  '.next', '.nuxt', 'coverage', '.pytest_cache',
])
const MAX_CONTENT_BYTES = 10_000

// ── Tree builders ──────────────────────────────────────────────────────────

/** Walk a FileSystemDirectoryHandle and build the tree WITHOUT reading file content. */
async function buildDirectoryTree(
  dirHandle: FileSystemDirectoryHandle,
  prefix: string,
): Promise<FsNode[]> {
  const nodes: FsNode[] = []

  for await (const [name, entry] of dirHandle) {
    if (IGNORE_SEGMENTS.has(name) || name.startsWith('.')) continue
    const path = prefix ? `${prefix}/${name}` : name

    if (entry.kind === 'directory') {
      const children = await buildDirectoryTree(
        entry as FileSystemDirectoryHandle,
        path,
      )
      if (children.length > 0) {
        nodes.push({ name, path, type: 'directory', children } satisfies DirNode)
      }
    } else {
      const ext = '.' + name.split('.').pop()?.toLowerCase()
      if (INCLUDE_EXTENSIONS.has(ext) || INCLUDE_NAMES.has(name)) {
        nodes.push({ name, path, type: 'file', extension: ext } satisfies FileNode)
      }
    }
  }

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

/** Build tree from a flat list of relative paths (FileList fallback). */
function buildTreeFromPaths(relativePaths: string[]): FsNode[] {
  type NestedMap = Map<string, NestedMap | null> // null = file

  function insertPath(root: NestedMap, parts: string[]) {
    const [head, ...tail] = parts
    if (tail.length === 0) {
      root.set(head, null)
    } else {
      if (!root.has(head)) root.set(head, new Map())
      insertPath(root.get(head) as NestedMap, tail)
    }
  }

  function toNodes(map: NestedMap, prefix: string): FsNode[] {
    const nodes: FsNode[] = []
    for (const [name, children] of map) {
      const path = prefix ? `${prefix}/${name}` : name
      if (children === null) {
        const ext = '.' + name.split('.').pop()?.toLowerCase()
        nodes.push({ name, path, type: 'file', extension: ext } satisfies FileNode)
      } else {
        const childNodes = toNodes(children, path)
        if (childNodes.length > 0) {
          nodes.push({ name, path, type: 'directory', children: childNodes } satisfies DirNode)
        }
      }
    }
    return nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }

  const root: NestedMap = new Map()
  for (const p of relativePaths) {
    const segments = p.split('/')
    if (segments.some(s => IGNORE_SEGMENTS.has(s) || s.startsWith('.'))) continue
    const name = segments[segments.length - 1]
    const ext = '.' + name.split('.').pop()?.toLowerCase()
    if (!INCLUDE_EXTENSIONS.has(ext) && !INCLUDE_NAMES.has(name)) continue
    insertPath(root, segments)
  }

  return toNodes(root, '')
}

// ── File readers ───────────────────────────────────────────────────────────

/** Read only selected files from a FileSystemDirectoryHandle. */
async function readSelectedFromHandle(
  dirHandle: FileSystemDirectoryHandle,
  selectedPaths: Set<string>,
): Promise<BrowserFile[]> {
  const files: BrowserFile[] = []

  async function walk(handle: FileSystemDirectoryHandle, prefix: string) {
    for await (const [name, entry] of handle) {
      if (IGNORE_SEGMENTS.has(name) || name.startsWith('.')) continue
      const path = prefix ? `${prefix}/${name}` : name

      if (entry.kind === 'directory') {
        const hasSelected = [...selectedPaths].some(
          p => p === path || p.startsWith(path + '/'),
        )
        if (hasSelected) await walk(entry as FileSystemDirectoryHandle, path)
      } else if (selectedPaths.has(path)) {
        try {
          const file = await (entry as FileSystemFileHandle).getFile()
          const text = await file.text()
          const ext = '.' + name.split('.').pop()?.toLowerCase()
          files.push({
            relative_path: path,
            name,
            extension: ext,
            size_kb: Math.round((file.size / 1024) * 100) / 100,
            content: text.slice(0, MAX_CONTENT_BYTES),
          })
        } catch { /* skip unreadable */ }
      }
    }
  }

  await walk(dirHandle, '')
  return files
}

/** Read selected files from the cached FileList map. */
async function readSelectedFromFileList(
  fileMap: Map<string, File>,
  selectedPaths: Set<string>,
): Promise<BrowserFile[]> {
  const files: BrowserFile[] = []
  for (const [path, file] of fileMap) {
    if (!selectedPaths.has(path)) continue
    try {
      const text = await file.text()
      const ext = '.' + file.name.split('.').pop()?.toLowerCase()
      files.push({
        relative_path: path,
        name: file.name,
        extension: ext,
        size_kb: Math.round((file.size / 1024) * 100) / 100,
        content: text.slice(0, MAX_CONTENT_BYTES),
      })
    } catch { /* skip */ }
  }
  return files
}

// ── Component ──────────────────────────────────────────────────────────────

type Phase = 'pick' | 'browse' | 'scanning'

interface FolderSelectorProps {
  onScanComplete: (result: ScanResponse) => void
}

export function FolderSelector({ onScanComplete }: FolderSelectorProps) {
  const [phase, setPhase] = useState<Phase>('pick')
  const [rootName, setRootName] = useState('')
  const [tree, setTree] = useState<FsNode[]>([])

  const dirHandleRef = useRef<FileSystemDirectoryHandle | null>(null)
  const fileListCacheRef = useRef<Map<string, File>>(new Map())
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function handlePickerClick() {
    if (phase === 'scanning') return

    if ('showDirectoryPicker' in window) {
      try {
        const handle = await (window as typeof window & {
          showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>
        }).showDirectoryPicker()

        dirHandleRef.current = handle
        fileListCacheRef.current = new Map()

        const nodes = await buildDirectoryTree(handle, '')
        setRootName(handle.name)
        setTree(nodes)
        setPhase('browse')
      } catch (err: unknown) {
        if ((err as { name?: string }).name === 'AbortError') return
        fileInputRef.current?.click()
      }
    } else {
      fileInputRef.current?.click()
    }
  }

  async function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    const rn = fileList[0].webkitRelativePath.split('/')[0] ?? 'project'

    // Build path → File map (drop root segment from path)
    const fileMap = new Map<string, File>()
    for (const file of Array.from(fileList)) {
      const segments = file.webkitRelativePath.split('/')
      const relativePath = segments.slice(1).join('/')
      fileMap.set(relativePath, file)
    }

    dirHandleRef.current = null
    fileListCacheRef.current = fileMap

    const nodes = buildTreeFromPaths(Array.from(fileMap.keys()))
    setRootName(rn)
    setTree(nodes)
    setPhase('browse')

    e.target.value = ''
  }

  async function handleConfirm(selectedPaths: Set<string>) {
    if (selectedPaths.size === 0) return
    setPhase('scanning')

    try {
      const files = dirHandleRef.current
        ? await readSelectedFromHandle(dirHandleRef.current, selectedPaths)
        : await readSelectedFromFileList(fileListCacheRef.current, selectedPaths)

      if (files.length === 0) {
        toast.error('No se encontraron archivos de código en la selección.')
        setPhase('browse')
        return
      }

      const result = await scanFromBrowser(rootName, files)
      onScanComplete(result)
    } catch (err: unknown) {
      const apiErr = err as { message?: string }
      toast.error(apiErr.message ?? 'Error al analizar el proyecto. ¿Está el backend corriendo?')
      setPhase('browse')
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (phase === 'browse') {
    return (
      <TreeBrowser
        rootName={rootName}
        tree={tree}
        onConfirm={handleConfirm}
        onCancel={() => setPhase('pick')}
      />
    )
  }

  if (phase === 'scanning') {
    return (
      <div className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--color-brand-primary)]" aria-hidden="true" />
        Leyendo archivos seleccionados…
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 items-center">
      {/* Hidden fallback input */}
      <input
        ref={fileInputRef}
        type="file"
        // @ts-expect-error webkitdirectory is non-standard
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={handleFileInputChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      <button
        type="button"
        onClick={handlePickerClick}
        className={[
          'flex items-center gap-3 rounded-xl border-2 border-dashed px-8 py-6 text-sm font-medium',
          'border-[var(--color-border-default)] text-[var(--color-text-secondary)]',
          'hover:border-[var(--color-brand-primary)] hover:text-[var(--color-text-primary)]',
          'focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]',
          'transition-colors duration-150 cursor-pointer min-h-[44px]',
        ].join(' ')}
        aria-label="Select project folder"
      >
        <FolderOpen className="w-5 h-5" aria-hidden="true" />
        <span>Seleccionar carpeta del proyecto</span>
      </button>
    </div>
  )
}
