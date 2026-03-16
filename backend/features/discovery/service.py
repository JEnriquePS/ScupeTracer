import ast
import json
import os
import re
from pathlib import Path
from typing import Any

import tomllib

from config import settings
from core.errors import DiscoveryError, PathSecurityError
from features.discovery.models import (
    BrowserFile, ConfigFile, ConfigFileType, FileNode, FileTree,
    ModuleMetadata, Skeleton,
)

# Directorios y archivos a ignorar siempre
IGNORE_DIRS = frozenset({
    ".git", "node_modules", "__pycache__", ".venv", "venv", "env",
    ".env", "dist", "build", ".next", ".nuxt", "coverage", ".pytest_cache",
    ".ruff_cache", ".mypy_cache", "htmlcov", ".tox", "eggs",
})

IGNORE_EXTENSIONS = frozenset({
    ".pyc", ".pyo", ".pyd", ".so", ".dll", ".exe", ".bin",
    ".jpg", ".jpeg", ".png", ".gif", ".ico", ".svg", ".webp",
    ".mp4", ".mp3", ".wav", ".pdf", ".zip", ".tar", ".gz",
    ".lock",  # package-lock.json, poetry.lock, etc.
})

# Config files reconocidos por nombre
CONFIG_FILE_NAMES: dict[str, ConfigFileType] = {
    "package.json": "package_json",
    "pyproject.toml": "pyproject_toml",
    "docker-compose.yml": "docker_compose",
    "docker-compose.yaml": "docker_compose",
    "requirements.txt": "requirements_txt",
    "Cargo.toml": "cargo_toml",
    "go.mod": "go_mod",
}

# Mapeo de extensión → lenguaje
EXT_TO_LANGUAGE: dict[str, str] = {
    ".py": "python",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".js": "javascript",
    ".jsx": "javascript",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".cs": "csharp",
    ".rb": "ruby",
    ".php": "php",
    ".kt": "kotlin",
    ".swift": "swift",
}


class FileSystemScanner:
    def scan(self, path: str) -> FileTree:
        """Scans a directory and returns a FileTree. Never reads file content."""
        resolved = self._validate_and_resolve_path(path)
        files: list[FileNode] = []
        directories: set[str] = set()

        for root, dirs, filenames in os.walk(resolved, followlinks=False):
            # Filter ignored directories in-place (modifies os.walk traversal)
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS and not d.startswith(".")]

            rel_root = os.path.relpath(root, resolved)
            if rel_root != ".":
                directories.add(rel_root)

            # Check depth
            depth = len(Path(root).relative_to(resolved).parts)
            if depth >= settings.max_scan_depth:
                dirs.clear()
                continue

            for filename in filenames:
                if len(files) >= settings.max_scan_files:
                    break

                filepath = Path(root) / filename
                ext = filepath.suffix.lower()

                if ext in IGNORE_EXTENSIONS:
                    continue

                try:
                    stat = filepath.stat()
                    size_kb = stat.st_size / 1024
                    if size_kb > settings.max_file_size_kb:
                        continue

                    rel_path = os.path.relpath(str(filepath), resolved)
                    files.append(FileNode(
                        path=str(filepath),
                        name=filename,
                        extension=ext,
                        size_kb=round(size_kb, 2),
                        relative_path=rel_path,
                    ))
                except (OSError, PermissionError):
                    continue

        return FileTree(
            root_path=str(resolved),
            files=files,
            total_files=len(files),
            directories=sorted(directories),
        )

    def _validate_and_resolve_path(self, path: str) -> Path:
        """Validates path security: must exist, be a directory, not be a system path."""
        try:
            resolved = Path(path).resolve()
        except (ValueError, OSError) as e:
            raise DiscoveryError(f"Invalid path: {e}")

        if not resolved.exists():
            raise DiscoveryError(f"Path does not exist: {path}")

        if not resolved.is_dir():
            raise DiscoveryError(f"Path is not a directory: {path}")

        # Block system-critical paths (resolve them too to handle macOS /private/* symlinks)
        blocked_prefixes = ["/etc", "/sys", "/proc", "/dev", "/boot", "/usr/bin", "/usr/sbin"]
        path_str = str(resolved)
        for blocked in blocked_prefixes:
            resolved_blocked = str(Path(blocked).resolve())
            for check in (blocked, resolved_blocked):
                if path_str == check or path_str.startswith(check + "/"):
                    raise PathSecurityError(path)

        return resolved


class MetadataExtractor:
    def extract(self, file_tree: FileTree) -> Skeleton:
        """Extracts metadata from FileTree to build a Skeleton for LLM inference."""
        config_files = self._extract_config_files(file_tree)
        tech_stack = self._infer_tech_stack(file_tree, config_files)
        languages = self._detect_languages(file_tree)
        modules = self._extract_modules(file_tree)
        project_name = self._infer_project_name(file_tree, config_files)

        return Skeleton(
            project_name=project_name,
            tech_stack=tech_stack,
            modules=modules,
            config_files=config_files,
            total_files=file_tree.total_files,
            languages=languages,
        )

    def _infer_project_name(self, file_tree: FileTree, config_files: list[ConfigFile]) -> str:
        # Prioritize package.json, then pyproject.toml, then directory name
        for cf in config_files:
            if cf.type == "package_json" and "name" in cf.raw_content:
                return cf.raw_content["name"]
        for cf in config_files:
            if cf.type == "pyproject_toml":
                name = cf.raw_content.get("project", {}).get("name")
                if name:
                    return name
        return Path(file_tree.root_path).name

    def _extract_config_files(self, file_tree: FileTree) -> list[ConfigFile]:
        result: list[ConfigFile] = []
        for node in file_tree.files:
            if node.name not in CONFIG_FILE_NAMES:
                continue
            file_type = CONFIG_FILE_NAMES[node.name]
            try:
                content = self._parse_config_file(node.path, file_type)
                result.append(ConfigFile(type=file_type, path=node.relative_path, raw_content=content))
            except Exception:
                continue
        return result

    def _parse_config_file(self, path: str, file_type: ConfigFileType) -> dict:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()

        if file_type == "package_json":
            return json.loads(content)
        elif file_type == "pyproject_toml":
            return tomllib.loads(content)
        elif file_type in ("docker_compose",):
            # Minimal yaml parse without requiring PyYAML
            return {"raw": content[:500]}  # safe truncation
        elif file_type == "requirements_txt":
            deps = [line.strip() for line in content.splitlines() if line.strip() and not line.startswith("#")]
            return {"dependencies": deps}
        elif file_type == "cargo_toml":
            return tomllib.loads(content)
        elif file_type == "go_mod":
            module_match = re.search(r"^module\s+(\S+)", content, re.MULTILINE)
            return {"module": module_match.group(1) if module_match else "unknown"}
        return {}

    def _infer_tech_stack(self, file_tree: FileTree, config_files: list[ConfigFile]) -> list[str]:
        tech: set[str] = set()

        for cf in config_files:
            if cf.type == "package_json":
                deps = {**cf.raw_content.get("dependencies", {}), **cf.raw_content.get("devDependencies", {})}
                if "react" in deps:
                    tech.add("React")
                if "next" in deps:
                    tech.add("Next.js")
                if "vue" in deps:
                    tech.add("Vue.js")
                if "fastapi" in deps or "django" in deps:
                    pass  # Won't appear in package.json normally
                if "typescript" in deps or "@types/node" in deps:
                    tech.add("TypeScript")
                if "tailwindcss" in deps:
                    tech.add("Tailwind CSS")
                if "@xyflow/react" in deps or "reactflow" in deps:
                    tech.add("React Flow")

            elif cf.type == "pyproject_toml":
                tech.add("Python")
                deps_list = cf.raw_content.get("project", {}).get("dependencies", [])
                deps_str = " ".join(deps_list).lower()
                if "fastapi" in deps_str:
                    tech.add("FastAPI")
                if "django" in deps_str:
                    tech.add("Django")
                if "flask" in deps_str:
                    tech.add("Flask")
                if "sqlalchemy" in deps_str:
                    tech.add("SQLAlchemy")
                if "langchain" in deps_str:
                    tech.add("LangChain")
                if "pydantic" in deps_str:
                    tech.add("Pydantic")

            elif cf.type == "requirements_txt":
                tech.add("Python")
                deps_str = " ".join(cf.raw_content.get("dependencies", [])).lower()
                if "fastapi" in deps_str:
                    tech.add("FastAPI")
                if "django" in deps_str:
                    tech.add("Django")
                if "langchain" in deps_str:
                    tech.add("LangChain")

            elif cf.type == "docker_compose":
                tech.add("Docker")

            elif cf.type == "cargo_toml":
                tech.add("Rust")

            elif cf.type == "go_mod":
                tech.add("Go")

        # Infer from file extensions
        exts = {node.extension for node in file_tree.files}
        if ".py" in exts:
            tech.add("Python")
        if ".ts" in exts or ".tsx" in exts:
            tech.add("TypeScript")
        if ".rs" in exts:
            tech.add("Rust")
        if ".go" in exts:
            tech.add("Go")
        if ".java" in exts:
            tech.add("Java")
        if ".cs" in exts:
            tech.add("C#")

        return sorted(tech)

    def _detect_languages(self, file_tree: FileTree) -> list[str]:
        langs: set[str] = set()
        for node in file_tree.files:
            lang = EXT_TO_LANGUAGE.get(node.extension)
            if lang:
                langs.add(lang)
        return sorted(langs)

    def _extract_modules(self, file_tree: FileTree) -> list[ModuleMetadata]:
        """Extract imports and class/function signatures. Max 100 modules for LLM context."""
        modules: list[ModuleMetadata] = []
        source_files = [
            f for f in file_tree.files
            if f.extension in EXT_TO_LANGUAGE and f.name not in CONFIG_FILE_NAMES
        ][:100]

        for node in source_files:
            lang = EXT_TO_LANGUAGE.get(node.extension, "unknown")
            try:
                if lang == "python":
                    meta = self._extract_python_module(node.path, node.relative_path)
                elif lang in ("typescript", "javascript"):
                    meta = self._extract_ts_js_module(node.path, node.relative_path, lang)
                else:
                    meta = ModuleMetadata(path=node.relative_path, language=lang, imports=[], class_names=[], function_names=[])
                modules.append(meta)
            except Exception:
                continue

        return modules

    def _extract_python_module(self, path: str, relative_path: str) -> ModuleMetadata:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            source = f.read()

        imports: list[str] = []
        class_names: list[str] = []
        function_names: list[str] = []

        try:
            tree = ast.parse(source)
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        imports.append(alias.name)
                elif isinstance(node, ast.ImportFrom):
                    if node.module:
                        imports.append(node.module)
                elif isinstance(node, ast.ClassDef):
                    class_names.append(node.name)
                elif isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
                    # Only top-level functions
                    function_names.append(node.name)
        except SyntaxError:
            # Fallback to regex for partial files
            imports = re.findall(r"^(?:import|from)\s+([\w.]+)", source, re.MULTILINE)
            class_names = re.findall(r"^class\s+(\w+)", source, re.MULTILINE)
            function_names = re.findall(r"^(?:async\s+)?def\s+(\w+)", source, re.MULTILINE)

        return ModuleMetadata(
            path=relative_path,
            language="python",
            imports=imports[:20],  # cap to keep skeleton manageable
            class_names=class_names[:10],
            function_names=function_names[:15],
        )

    def extract_from_browser_files(self, files: list[BrowserFile], root_name: str) -> tuple[FileTree, Skeleton]:
        """Build FileTree + Skeleton from files sent by the browser (no server filesystem access)."""
        file_nodes = [
            FileNode(
                path=f.relative_path,
                name=f.name,
                extension=f.extension,
                size_kb=f.size_kb,
                relative_path=f.relative_path,
            )
            for f in files
        ]
        dirs = sorted({str(Path(f.relative_path).parent) for f in files if Path(f.relative_path).parent != Path(".")})
        file_tree = FileTree(
            root_path=root_name,
            files=file_nodes,
            total_files=len(file_nodes),
            directories=dirs,
        )

        content_map = {f.relative_path: f.content for f in files}
        config_files = self._extract_config_files_from_content(files)
        tech_stack = self._infer_tech_stack(file_tree, config_files)
        languages = self._detect_languages(file_tree)
        modules = self._extract_modules_from_content(files, content_map)
        project_name = self._infer_project_name(file_tree, config_files)

        skeleton = Skeleton(
            project_name=project_name,
            tech_stack=tech_stack,
            modules=modules,
            config_files=config_files,
            total_files=len(file_nodes),
            languages=languages,
        )
        return file_tree, skeleton

    def _extract_config_files_from_content(self, files: list[BrowserFile]) -> list[ConfigFile]:
        result: list[ConfigFile] = []
        for f in files:
            if f.name not in CONFIG_FILE_NAMES:
                continue
            file_type = CONFIG_FILE_NAMES[f.name]
            try:
                content = self._parse_config_content(f.content, file_type)
                result.append(ConfigFile(type=file_type, path=f.relative_path, raw_content=content))
            except Exception:
                continue
        return result

    def _parse_config_content(self, content: str, file_type: ConfigFileType) -> dict:
        if file_type == "package_json":
            return json.loads(content)
        elif file_type in ("pyproject_toml", "cargo_toml"):
            return tomllib.loads(content)
        elif file_type == "docker_compose":
            return {"raw": content[:500]}
        elif file_type == "requirements_txt":
            deps = [line.strip() for line in content.splitlines() if line.strip() and not line.startswith("#")]
            return {"dependencies": deps}
        elif file_type == "go_mod":
            module_match = re.search(r"^module\s+(\S+)", content, re.MULTILINE)
            return {"module": module_match.group(1) if module_match else "unknown"}
        return {}

    def _extract_modules_from_content(self, files: list[BrowserFile], content_map: dict[str, str]) -> list[ModuleMetadata]:
        modules: list[ModuleMetadata] = []
        source_files = [
            f for f in files
            if f.extension in EXT_TO_LANGUAGE and f.name not in CONFIG_FILE_NAMES
        ][:100]

        for f in source_files:
            lang = EXT_TO_LANGUAGE.get(f.extension, "unknown")
            source = content_map.get(f.relative_path, "")
            try:
                if lang == "python":
                    meta = self._extract_python_module_from_source(source, f.relative_path)
                elif lang in ("typescript", "javascript"):
                    meta = self._extract_ts_js_module_from_source(source, f.relative_path, lang)
                else:
                    meta = ModuleMetadata(path=f.relative_path, language=lang, imports=[], class_names=[], function_names=[])
                modules.append(meta)
            except Exception:
                continue
        return modules

    def _extract_python_module_from_source(self, source: str, relative_path: str) -> ModuleMetadata:
        imports: list[str] = []
        class_names: list[str] = []
        function_names: list[str] = []
        try:
            tree = ast.parse(source)
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        imports.append(alias.name)
                elif isinstance(node, ast.ImportFrom):
                    if node.module:
                        imports.append(node.module)
                elif isinstance(node, ast.ClassDef):
                    class_names.append(node.name)
                elif isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
                    function_names.append(node.name)
        except SyntaxError:
            imports = re.findall(r"^(?:import|from)\s+([\w.]+)", source, re.MULTILINE)
            class_names = re.findall(r"^class\s+(\w+)", source, re.MULTILINE)
            function_names = re.findall(r"^(?:async\s+)?def\s+(\w+)", source, re.MULTILINE)
        return ModuleMetadata(
            path=relative_path, language="python",
            imports=imports[:20], class_names=class_names[:10], function_names=function_names[:15],
        )

    def _extract_ts_js_module_from_source(self, source: str, relative_path: str, lang: str) -> ModuleMetadata:
        imports = re.findall(r"(?:import|from)\s+['\"]([^'\"]+)['\"]", source)
        imports += re.findall(r"require\(['\"]([^'\"]+)['\"]\)", source)
        class_names = re.findall(r"(?:class|interface|type)\s+(\w+)", source)
        function_names = re.findall(r"(?:function|const|export\s+function)\s+(\w+)\s*(?:\(|=\s*(?:async\s*)?\()", source)
        return ModuleMetadata(
            path=relative_path, language=lang,
            imports=list(dict.fromkeys(imports))[:20],
            class_names=list(dict.fromkeys(class_names))[:10],
            function_names=list(dict.fromkeys(function_names))[:15],
        )

    def _extract_ts_js_module(self, path: str, relative_path: str, lang: str) -> ModuleMetadata:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            source = f.read()

        # Regex-based extraction for TS/JS (no AST in MVP)
        imports = re.findall(r"(?:import|from)\s+['\"]([^'\"]+)['\"]", source)
        imports += re.findall(r"require\(['\"]([^'\"]+)['\"]\)", source)
        class_names = re.findall(r"(?:class|interface|type)\s+(\w+)", source)
        function_names = re.findall(r"(?:function|const|export\s+function)\s+(\w+)\s*(?:\(|=\s*(?:async\s*)?\()", source)

        return ModuleMetadata(
            path=relative_path,
            language=lang,
            imports=list(dict.fromkeys(imports))[:20],  # dedup, cap
            class_names=list(dict.fromkeys(class_names))[:10],
            function_names=list(dict.fromkeys(function_names))[:15],
        )
