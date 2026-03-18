// C4 Model levels
export enum C4Level {
  CONTEXT = 1,
  CONTAINER = 2,
  COMPONENT = 3,
  CODE = 4,
}

// C4 element types
export enum C4ElementType {
  PERSON = 'Person',
  SOFTWARE_SYSTEM = 'SoftwareSystem',
  CONTAINER = 'Container',
  COMPONENT = 'Component',
}

// Core domain types
export interface C4Element {
  readonly id: string
  readonly name: string
  readonly type: C4ElementType
  readonly technology?: string
  readonly description: string
}

export interface C4Relationship {
  readonly sourceId: string
  readonly targetId: string
  readonly description: string
  readonly technology?: string
}

export interface C4Model {
  readonly level: C4Level
  readonly elements: C4Element[]
  readonly relationships: C4Relationship[]
}

export interface ModuleMetadata {
  readonly path: string
  readonly imports: string[]
  readonly classNames: string[]
  readonly functionNames: string[]
}

export interface Skeleton {
  readonly projectName: string
  readonly techStack: string[]
  readonly modules: ModuleMetadata[]
}

export interface ProjectMetadata {
  readonly name: string
  readonly rootPath: string
  readonly totalFiles: number
  readonly detectedTechStack: string[]
}

// API response envelope
export interface ApiResponse<T> {
  readonly data: T
  readonly error?: never
}

export interface ApiError {
  readonly error: string
  readonly message: string
  readonly data?: never
}

export type ApiResult<T> = ApiResponse<T> | ApiError

// Application state
export interface WorkspaceState {
  readonly projectPath: string
  readonly currentLevel: C4Level
  readonly levelHistory: C4Level[]
  readonly model: C4Model | null
}
