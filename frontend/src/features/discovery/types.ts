export interface DirNode {
  name: string
  path: string
  type: 'directory'
  children: FsNode[]
}

export interface FileNode {
  name: string
  path: string
  type: 'file'
  extension: string
}

export type FsNode = DirNode | FileNode
