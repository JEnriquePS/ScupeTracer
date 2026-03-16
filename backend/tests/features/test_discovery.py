import json
import tempfile
from pathlib import Path

import pytest

from features.discovery.models import ScanRequest
from features.discovery.service import FileSystemScanner, MetadataExtractor


@pytest.fixture
def sample_project(tmp_path: Path) -> Path:
    """Creates a minimal project structure for testing."""
    # Python file
    (tmp_path / "main.py").write_text(
        "from fastapi import FastAPI\nfrom config import settings\n\nclass App:\n    pass\n\ndef create_app():\n    pass\n"
    )
    # TypeScript file
    (tmp_path / "index.ts").write_text(
        "import { useState } from 'react'\nimport axios from 'axios'\n\nfunction App() {}\nexport default App\n"
    )
    # package.json
    (tmp_path / "package.json").write_text(
        json.dumps({"name": "test-project", "dependencies": {"react": "^19.0.0", "typescript": "~5.7.0"}})
    )
    # pyproject.toml
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "test-backend"\ndependencies = ["fastapi>=0.115.0", "langchain>=0.3.0"]\n'
    )
    # Nested subdir
    subdir = tmp_path / "features" / "auth"
    subdir.mkdir(parents=True)
    (subdir / "service.py").write_text("class AuthService:\n    def login(self): pass\n")
    # Should be ignored
    ignored = tmp_path / "node_modules"
    ignored.mkdir()
    (ignored / "package.json").write_text("{}")

    return tmp_path


class TestFileSystemScanner:
    def test_scan_returns_file_tree(self, sample_project: Path):
        scanner = FileSystemScanner()
        tree = scanner.scan(str(sample_project))

        assert tree.root_path == str(sample_project)
        assert tree.total_files > 0

    def test_scan_ignores_node_modules(self, sample_project: Path):
        scanner = FileSystemScanner()
        tree = scanner.scan(str(sample_project))

        paths = [f.relative_path for f in tree.files]
        assert not any("node_modules" in p for p in paths)

    def test_scan_rejects_nonexistent_path(self):
        scanner = FileSystemScanner()
        from core.errors import DiscoveryError
        with pytest.raises(DiscoveryError):
            scanner.scan("/nonexistent/path/12345")

    def test_scan_rejects_system_path(self):
        scanner = FileSystemScanner()
        from core.errors import PathSecurityError
        with pytest.raises(PathSecurityError):
            scanner.scan("/etc")

    def test_scan_rejects_file_path(self, sample_project: Path):
        scanner = FileSystemScanner()
        from core.errors import DiscoveryError
        with pytest.raises(DiscoveryError):
            scanner.scan(str(sample_project / "main.py"))


class TestMetadataExtractor:
    def test_extracts_tech_stack_from_package_json(self, sample_project: Path):
        scanner = FileSystemScanner()
        extractor = MetadataExtractor()
        tree = scanner.scan(str(sample_project))
        skeleton = extractor.extract(tree)

        assert "React" in skeleton.tech_stack
        assert "TypeScript" in skeleton.tech_stack

    def test_extracts_tech_stack_from_pyproject(self, sample_project: Path):
        scanner = FileSystemScanner()
        extractor = MetadataExtractor()
        tree = scanner.scan(str(sample_project))
        skeleton = extractor.extract(tree)

        assert "Python" in skeleton.tech_stack
        assert "FastAPI" in skeleton.tech_stack

    def test_extracts_python_module_metadata(self, sample_project: Path):
        scanner = FileSystemScanner()
        extractor = MetadataExtractor()
        tree = scanner.scan(str(sample_project))
        skeleton = extractor.extract(tree)

        python_modules = [m for m in skeleton.modules if m.language == "python"]
        assert len(python_modules) > 0

        main_module = next((m for m in python_modules if "main.py" in m.path), None)
        assert main_module is not None
        assert "fastapi" in [i.lower() for i in main_module.imports]
        assert "App" in main_module.class_names

    def test_project_name_from_package_json(self, sample_project: Path):
        scanner = FileSystemScanner()
        extractor = MetadataExtractor()
        tree = scanner.scan(str(sample_project))
        skeleton = extractor.extract(tree)

        assert skeleton.project_name == "test-project"

    def test_detects_languages(self, sample_project: Path):
        scanner = FileSystemScanner()
        extractor = MetadataExtractor()
        tree = scanner.scan(str(sample_project))
        skeleton = extractor.extract(tree)

        assert "python" in skeleton.languages
        assert "typescript" in skeleton.languages


class TestScanEndpoint:
    def test_scan_endpoint_returns_200(self, client, sample_project: Path):
        response = client.post("/api/discovery/scan", json={"path": str(sample_project)})
        assert response.status_code == 200
        data = response.json()
        assert "file_tree" in data
        assert "skeleton" in data

    def test_scan_endpoint_rejects_invalid_path(self, client):
        response = client.post("/api/discovery/scan", json={"path": "/nonexistent/12345"})
        assert response.status_code == 422

    def test_scan_endpoint_rejects_system_path(self, client):
        response = client.post("/api/discovery/scan", json={"path": "/etc"})
        assert response.status_code == 403
