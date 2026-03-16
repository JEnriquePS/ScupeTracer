from pathlib import Path
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal


class FileNode(BaseModel):
    model_config = ConfigDict(frozen=True)
    path: str
    name: str
    extension: str  # incluye el punto, ej: ".py", ".ts"
    size_kb: float
    relative_path: str  # relativo al root del proyecto


class FileTree(BaseModel):
    model_config = ConfigDict(frozen=True)
    root_path: str
    files: list[FileNode]
    total_files: int
    directories: list[str]  # lista de directorios únicos (relativos)


class ModuleMetadata(BaseModel):
    model_config = ConfigDict(frozen=True)
    path: str  # relativo al root
    language: str  # "python", "typescript", "javascript", "unknown"
    imports: list[str]
    class_names: list[str]
    function_names: list[str]


ConfigFileType = Literal["package_json", "pyproject_toml", "docker_compose", "requirements_txt", "cargo_toml", "go_mod", "unknown"]


class ConfigFile(BaseModel):
    model_config = ConfigDict(frozen=True)
    type: ConfigFileType
    path: str
    raw_content: dict  # contenido parseado del config


class Skeleton(BaseModel):
    model_config = ConfigDict(frozen=True)
    project_name: str
    tech_stack: list[str]  # ej: ["Python", "FastAPI", "React", "TypeScript"]
    modules: list[ModuleMetadata]
    config_files: list[ConfigFile]
    total_files: int
    languages: list[str]  # lenguajes detectados


class ScanRequest(BaseModel):
    path: str

    def model_post_init(self, __context) -> None:
        # Basic validation
        if not self.path.strip():
            raise ValueError("Path cannot be empty")


class BrowserFile(BaseModel):
    """A file sent from the browser via File System Access API."""
    model_config = ConfigDict(frozen=True)
    relative_path: str   # e.g. "src/features/auth/service.py"
    name: str
    extension: str       # includes dot, e.g. ".py"
    size_kb: float
    content: str         # file content (capped in browser before sending)


class BrowserScanRequest(BaseModel):
    root_name: str       # folder name (from FileSystemDirectoryHandle.name)
    files: list[BrowserFile]


class ScanResponse(BaseModel):
    file_tree: FileTree
    skeleton: Skeleton
