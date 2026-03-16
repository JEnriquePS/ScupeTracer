"""Integration tests for the full scan → spit pipeline."""
import json
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest


VALID_DSL = '''workspace "Integration Test" {
  model {
    user = person "User" "End user"
    system = softwareSystem "My App" "Core system" {
      api = container "API" "Backend" "FastAPI"
      db = container "Database" "Storage" "PostgreSQL"
      api -> db "Reads/writes" "SQL"
    }
    user -> api "Uses" "HTTPS"
  }
}'''


@pytest.fixture
def sample_project(tmp_path: Path) -> Path:
    (tmp_path / "main.py").write_text(
        "from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get('/')\ndef root(): return {}\n"
    )
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "test-app"\ndependencies = ["fastapi>=0.115.0"]\n'
    )
    return tmp_path


class TestScanThenSpit:
    def test_full_pipeline_mock_llm(self, client, sample_project: Path):
        """Full flow: scan → extract skeleton → spit with mocked LLM."""
        # Step 1: Scan
        scan_response = client.post(
            "/api/discovery/scan",
            json={"path": str(sample_project)}
        )
        assert scan_response.status_code == 200
        scan_data = scan_response.json()
        skeleton = scan_data["skeleton"]

        assert skeleton["project_name"] == "test-app"
        assert "Python" in skeleton["tech_stack"]

        # Step 2: Spit with mocked LLM
        with patch("features.modeling.router._inference") as mock_inference:
            from features.modeling.models import (
                ArchitectureInference, C4Level, DSLCode, C4Model, C4Element, C4Relationship
            )
            mock_model = C4Model(
                level=C4Level.CONTEXT,
                elements=[
                    C4Element(id="elem1", name="User", type="Person", description="End user"),
                    C4Element(id="elem2", name="My App", type="SoftwareSystem", description="Core system"),
                ],
                relationships=[
                    C4Relationship(source_id="elem1", target_id="elem2", description="Uses")
                ]
            )
            mock_inference.generate_c4_model = AsyncMock(
                return_value=ArchitectureInference(
                    dsl=DSLCode(raw=VALID_DSL),
                    model=mock_model,
                )
            )

            spit_response = client.post(
                "/api/modeling/spit",
                json={"skeleton": skeleton, "level": 1}
            )
            assert spit_response.status_code == 200
            spit_data = spit_response.json()

            assert len(spit_data["nodes"]) == 2
            assert len(spit_data["edges"]) == 1
            assert "dsl" in spit_data

    def test_scan_to_skeleton_preserves_privacy(self, client, sample_project: Path):
        """Verify no file content leaks in the scan response."""
        response = client.post(
            "/api/discovery/scan",
            json={"path": str(sample_project)}
        )
        assert response.status_code == 200
        response_str = json.dumps(response.json())

        # The actual source code content should NOT appear in response
        assert "def root()" not in response_str
        assert "FastAPI()" not in response_str


class TestHealthEndpoints:
    def test_root_health_endpoint(self, client):
        with patch("main.httpx") as mock_httpx:
            mock_client = AsyncMock()
            mock_response = MagicMock()
            mock_response.status_code = 200
            mock_client.__aenter__ = AsyncMock(return_value=mock_client)
            mock_client.__aexit__ = AsyncMock(return_value=None)
            mock_client.get = AsyncMock(return_value=mock_response)
            mock_httpx.AsyncClient.return_value = mock_client

            response = client.get("/api/health")
            assert response.status_code == 200
            data = response.json()
            assert "status" in data
            assert "ollama" in data

    def test_modeling_health_endpoint(self, client):
        with patch("features.modeling.router.httpx") as mock_httpx:
            mock_client = AsyncMock()
            mock_response = MagicMock()
            mock_response.status_code = 200
            mock_response.json.return_value = {"models": [{"name": "qwen2.5-coder:7b"}]}
            mock_client.__aenter__ = AsyncMock(return_value=mock_client)
            mock_client.__aexit__ = AsyncMock(return_value=None)
            mock_client.get = AsyncMock(return_value=mock_response)
            mock_httpx.AsyncClient.return_value = mock_client

            response = client.get("/api/modeling/health")
            assert response.status_code == 200
