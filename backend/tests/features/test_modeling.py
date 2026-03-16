from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from features.modeling.models import (
    C4Level, DSLCode, ReactFlowNode, ReactFlowEdge,
)
from features.modeling.service import DSLToModelConverter, ModelToReactFlowConverter


VALID_DSL = '''workspace "TestProject" {
  model {
    user = person "End User" "Uses the app"
    system = softwareSystem "My System" "Core platform" {
      webApp = container "Web App" "Frontend" "React"
      api = container "API" "Backend" "FastAPI"

      webApp -> api "Calls" "HTTPS"
    }
    user -> webApp "Uses" "HTTPS"
  }
}'''

INVALID_DSL_NO_WORKSPACE = '''
model {
  user = person "User"
}
'''

INVALID_DSL_UNBALANCED = '''workspace "X" {
  model {
    user = person "User" "desc"
'''

INVALID_DSL_NO_ELEMENTS = '''workspace "X" {
  model {
  }
}'''


class TestDSLCode:
    def test_validates_correct_dsl(self):
        dsl = DSLCode(raw=VALID_DSL)
        assert dsl.validate_grammar() is True

    def test_rejects_dsl_without_workspace(self):
        dsl = DSLCode(raw=INVALID_DSL_NO_WORKSPACE)
        assert dsl.validate_grammar() is False

    def test_rejects_unbalanced_braces(self):
        dsl = DSLCode(raw=INVALID_DSL_UNBALANCED)
        assert dsl.validate_grammar() is False

    def test_rejects_dsl_without_elements(self):
        dsl = DSLCode(raw=INVALID_DSL_NO_ELEMENTS)
        assert dsl.validate_grammar() is False

    def test_strips_markdown_fences(self):
        with_fences = "```structurizr\n" + VALID_DSL + "\n```"
        dsl = DSLCode(raw=with_fences).strip_markdown()
        assert "```" not in dsl.raw
        assert dsl.validate_grammar() is True

    def test_strips_generic_code_fences(self):
        with_fences = "```\n" + VALID_DSL + "\n```"
        dsl = DSLCode(raw=with_fences).strip_markdown()
        assert "```" not in dsl.raw


class TestDSLToModelConverter:
    def test_extracts_all_elements(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        assert len(model.elements) == 4  # user, system, webApp, api
        names = {e.name for e in model.elements}
        assert "End User" in names
        assert "Web App" in names
        assert "API" in names

    def test_extracts_element_types(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        types = {e.type for e in model.elements}
        assert "Person" in types
        assert "SoftwareSystem" in types
        assert "Container" in types

    def test_extracts_technology(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        web_app = next(e for e in model.elements if e.name == "Web App")
        assert web_app.technology == "React"

    def test_extracts_relationships(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        assert len(model.relationships) >= 1

    def test_relationships_reference_valid_ids(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        element_ids = {e.id for e in model.elements}
        for rel in model.relationships:
            assert rel.source_id in element_ids, f"source_id {rel.source_id} not in elements"
            assert rel.target_id in element_ids, f"target_id {rel.target_id} not in elements"

    def test_no_self_relationships(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)

        for rel in model.relationships:
            assert rel.source_id != rel.target_id


class TestModelToReactFlowConverter:
    def test_converts_elements_to_nodes(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)
        nodes, edges = ModelToReactFlowConverter.convert(model)

        assert len(nodes) == len(model.elements)
        assert all(n.type == "c4" for n in nodes)

    def test_node_data_has_required_fields(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)
        nodes, _ = ModelToReactFlowConverter.convert(model)

        for node in nodes:
            assert "label" in node.data
            assert "elementType" in node.data
            assert "level" in node.data

    def test_converts_relationships_to_edges(self):
        dsl = DSLCode(raw=VALID_DSL)
        model = DSLToModelConverter.convert(dsl, C4Level.CONTEXT)
        _, edges = ModelToReactFlowConverter.convert(model)

        assert len(edges) == len(model.relationships)
        for edge in edges:
            assert edge.source
            assert edge.target


class TestSpitEndpoint:
    def test_spit_endpoint_with_mock_llm(self, client):
        import features.modeling.router as router_module
        import features.modeling.service as svc_module

        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=MagicMock(content=VALID_DSL))

        with patch("features.modeling.service.ChatOllama", return_value=mock_llm):
            # Replace the module-level singleton used by the router
            mock_inference = svc_module.InferenceService()
            router_module._inference = mock_inference

            skeleton = {
                "project_name": "TestProject",
                "tech_stack": ["Python", "React"],
                "modules": [],
                "config_files": [],
                "total_files": 10,
                "languages": ["python"],
            }
            response = client.post(
                "/api/modeling/spit",
                json={"skeleton": skeleton, "level": 1},
            )
            assert response.status_code == 200
            data = response.json()
            assert "nodes" in data
            assert "edges" in data
            assert "dsl" in data
