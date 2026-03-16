import { apiClient } from '../../core/api/client'
import type { Skeleton } from '../../core/types'

export interface ScanResponse {
  file_tree: {
    root_path: string
    total_files: number
    directories: string[]
  }
  skeleton: Skeleton
}

export async function scanProject(path: string): Promise<ScanResponse> {
  const { data } = await apiClient.post<ScanResponse>('/discovery/scan', { path })
  return data
}

export interface BrowserFile {
  relative_path: string
  name: string
  extension: string
  size_kb: number
  content: string
}

export async function scanFromBrowser(rootName: string, files: BrowserFile[]): Promise<ScanResponse> {
  const { data } = await apiClient.post<ScanResponse>('/discovery/scan-browser', {
    root_name: rootName,
    files,
  })
  return data
}
