import json
import logging
import re
import uuid
from typing import AsyncIterator

from langchain_ollama import ChatOllama
from langchain_core.messages import HumanMessage

from config import settings
from core.errors import DSLValidationError, InferenceError, OllamaConnectionError
from features.modeling.models import (
    ArchitectureInference, C4Element, C4ElementType, C4Level,
    C4Model, C4Relationship, DSLCode, ReactFlowEdge, ReactFlowNode,
)

logger = logging.getLogger(__name__)

# Element type keywords in DSL → normalized type
DSL_TYPE_MAP = {
    "person": "Person",
    "softwaresystem": "SoftwareSystem",
    "container": "Container",
    "component": "Component",
}

MAX_RETRIES = 2


def _load_prompt(filename: str) -> str:
    from pathlib import Path
    prompt_path = Path(__file__).parent / "prompts" / filename
    return prompt_path.read_text(encoding="utf-8")


class InferenceService:
    def __init__(self):
        self._llm = ChatOllama(
            model=settings.ollama_model,
            base_url=settings.ollama_base_url,
            temperature=0.1,
            num_predict=2048,
        )

    def _get_llm(self, model: str | None) -> ChatOllama:
        """Return LLM instance, using override model if provided."""
        if model and model != self._llm.model:
            return ChatOllama(
                model=model,
                base_url=settings.ollama_base_url,
                temperature=0.1,
                num_predict=2048,
            )
        return self._llm

    async def generate_c4_model(
        self, skeleton: dict, level: C4Level, model: str | None = None
    ) -> ArchitectureInference:
        """Generate a C4 model from a project skeleton using Ollama."""
        llm = self._get_llm(model)
        prompt_template = _load_prompt("c4_context_level.txt")
        skeleton_json = json.dumps(skeleton, indent=2, default=str)
        # Truncate skeleton to avoid overwhelming LLM context window
        if len(skeleton_json) > 8000:
            skeleton_json = skeleton_json[:8000] + "\n... (truncated)"
        prompt = prompt_template.replace("{skeleton_json}", skeleton_json)

        dsl = await self._invoke_with_retry(prompt, llm)
        c4_model = DSLToModelConverter.convert(dsl, level)
        return ArchitectureInference(dsl=dsl, model=c4_model)

    async def generate_drilldown(
        self, skeleton: dict, container_id: str, container_name: str,
        container_tech: str, current_level: C4Level = C4Level.CONTAINER,
        model: str | None = None,
    ) -> ArchitectureInference:
        """Generate the next C4 level for a given element.

        current_level == CONTAINER → generates Component level (L3)
        current_level == COMPONENT → generates Code level (L4)
        """
        llm = self._get_llm(model)
        skeleton_json = json.dumps(skeleton, indent=2, default=str)
        if len(skeleton_json) > 6000:
            skeleton_json = skeleton_json[:6000] + "\n... (truncated)"

        if current_level == C4Level.COMPONENT:
            prompt_template = _load_prompt("c4_code_level.txt")
            target_level = C4Level.CODE
            prompt = (
                prompt_template
                .replace("{skeleton_json}", skeleton_json)
                .replace("{component_name}", container_name)
                .replace("{component_tech}", container_tech)
            )
        else:
            prompt_template = _load_prompt("c4_drilldown_level.txt")
            target_level = C4Level.COMPONENT
            prompt = (
                prompt_template
                .replace("{skeleton_json}", skeleton_json)
                .replace("{container_name}", container_name)
                .replace("{container_tech}", container_tech)
            )

        dsl = await self._invoke_with_retry(prompt, llm)
        c4_model = DSLToModelConverter.convert(dsl, target_level)
        return ArchitectureInference(dsl=dsl, model=c4_model)

    async def stream_c4_model(
        self, skeleton: dict, level: C4Level, model: str | None = None
    ) -> AsyncIterator[dict]:
        """Stream LLM tokens then yield parsed result as SSE events.

        Yields dicts with shape:
          {"type": "token",  "content": "..."}        — raw token
          {"type": "retry",  "attempt": N}             — retrying after validation fail
          {"type": "done",   "nodes": [...], "edges": [...], "dsl": "..."}
          {"type": "error",  "message": "..."}
        """
        llm = self._get_llm(model)
        prompt_template = _load_prompt("c4_context_level.txt")
        skeleton_json = json.dumps(skeleton, indent=2, default=str)
        if len(skeleton_json) > 8000:
            skeleton_json = skeleton_json[:8000] + "\n... (truncated)"
        prompt = prompt_template.replace("{skeleton_json}", skeleton_json)

        for attempt in range(MAX_RETRIES + 1):
            if attempt > 0:
                yield {"type": "retry", "attempt": attempt + 1}

            accumulated = ""
            try:
                async for chunk in llm.astream([HumanMessage(content=prompt)]):
                    if chunk.content:
                        token = str(chunk.content)
                        accumulated += token
                        yield {"type": "token", "content": token}
            except Exception as e:
                yield {"type": "error", "message": str(e)}
                return

            dsl = DSLCode(raw=accumulated).strip_markdown()
            if dsl.validate_grammar():
                logger.info("Stream DSL validated on attempt %d", attempt + 1)
                c4_model = DSLToModelConverter.convert(dsl, level)
                nodes, edges = ModelToReactFlowConverter.convert(c4_model)
                yield {
                    "type": "done",
                    "nodes": [n.model_dump() for n in nodes],
                    "edges": [e.model_dump() for e in edges],
                    "dsl": dsl.raw,
                }
                return

            logger.warning("Stream DSL validation failed on attempt %d", attempt + 1)
            prompt = (
                prompt
                + f"\n\nPREVIOUS ATTEMPT FAILED VALIDATION. Here was your output:\n{accumulated}\n\n"
                + "Please fix it: ensure the workspace{} block has balanced braces and at least one valid C4 element."
            )

        yield {"type": "error", "message": "Failed to generate valid architecture after retries"}

    async def stream_tokens(self, prompt: str) -> AsyncIterator[str]:
        """Stream raw tokens from Ollama for SSE endpoints."""
        try:
            async for chunk in self._llm.astream([HumanMessage(content=prompt)]):
                if chunk.content:
                    yield str(chunk.content)
        except Exception as e:
            raise OllamaConnectionError() from e

    async def _invoke_with_retry(self, prompt: str, llm: ChatOllama) -> DSLCode:
        """Invoke LLM with up to MAX_RETRIES attempts if DSL validation fails."""
        last_error: Exception | None = None

        for attempt in range(MAX_RETRIES + 1):
            try:
                response = await llm.ainvoke([HumanMessage(content=prompt)])
                raw_dsl = str(response.content)
                dsl = DSLCode(raw=raw_dsl).strip_markdown()

                if dsl.validate_grammar():
                    logger.info("DSL validated successfully on attempt %d", attempt + 1)
                    return dsl

                logger.warning("DSL validation failed on attempt %d, retrying...", attempt + 1)
                # Add correction instruction for retry
                prompt = (
                    prompt
                    + f"\n\nPREVIOUS ATTEMPT FAILED VALIDATION. Here was your output:\n{raw_dsl}\n\n"
                    + "Please fix it: ensure the workspace{} block has balanced braces and at least one valid C4 element."
                )
                last_error = DSLValidationError(raw_dsl[:200])

            except Exception as e:
                if "connection" in str(e).lower() or "refused" in str(e).lower():
                    raise OllamaConnectionError() from e
                raise InferenceError(f"LLM invocation failed: {e}") from e

        raise last_error or DSLValidationError("Empty DSL after retries")


class DSLToModelConverter:
    """Converts Structurizr DSL string into C4Model domain entities."""

    @staticmethod
    def convert(dsl: DSLCode, level: C4Level) -> C4Model:
        elements = DSLToModelConverter._extract_elements(dsl.raw)
        relationships = DSLToModelConverter._extract_relationships(dsl.raw, elements)
        return C4Model(level=level, elements=elements, relationships=relationships)

    @staticmethod
    def _extract_elements(dsl: str) -> list[C4Element]:
        elements: list[C4Element] = []
        seen_ids: set[str] = set()

        # Pattern: varName = elementType "Name" "Description" "Technology"
        # Also handles: varName = elementType "Name" "Description"
        pattern = re.compile(
            r'(\w+)\s*=\s*(person|softwareSystem|container|component)\s+'
            r'"([^"]+)"'          # Name
            r'(?:\s+"([^"]*)")?'  # Optional description
            r'(?:\s+"([^"]*)")?', # Optional technology
            re.IGNORECASE,
        )

        for match in pattern.finditer(dsl):
            var_name, elem_type_raw, name, description, technology = match.groups()

            elem_type = DSL_TYPE_MAP.get(elem_type_raw.lower(), "SoftwareSystem")

            # Use var_name as ID for relationship resolution, generate UUID for uniqueness
            element_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, var_name))

            if element_id in seen_ids:
                continue
            seen_ids.add(element_id)

            elements.append(C4Element(
                id=element_id,
                name=name,
                type=elem_type,
                technology=technology or None,
                description=description or "",
            ))

        return elements

    @staticmethod
    def _extract_relationships(dsl: str, elements: list[C4Element]) -> list[C4Relationship]:
        """Extract relationships. Resolves var names to element IDs."""
        relationships: list[C4Relationship] = []

        # Build var_name → element_id mapping
        # We need to re-parse to get var names alongside element IDs
        pattern_vars = re.compile(
            r'(\w+)\s*=\s*(person|softwareSystem|container|component)\s+"([^"]+)"',
            re.IGNORECASE,
        )
        var_to_id: dict[str, str] = {}
        for match in pattern_vars.finditer(dsl):
            var_name, _, name = match.groups()
            element_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, var_name))
            var_to_id[var_name] = element_id

        # Pattern: sourceVar -> targetVar "description" "technology"
        rel_pattern = re.compile(
            r'(\w+)\s*->\s*(\w+)'
            r'(?:\s+"([^"]*)")?'   # Optional description
            r'(?:\s+"([^"]*)")?',  # Optional technology
        )

        seen_rels: set[tuple[str, str]] = set()
        for match in rel_pattern.finditer(dsl):
            source_var, target_var, description, technology = match.groups()

            source_id = var_to_id.get(source_var)
            target_id = var_to_id.get(target_var)

            if not source_id or not target_id:
                continue
            if source_id == target_id:
                continue

            rel_key = (source_id, target_id)
            if rel_key in seen_rels:
                continue
            seen_rels.add(rel_key)

            relationships.append(C4Relationship(
                source_id=source_id,
                target_id=target_id,
                description=description or "",
                technology=technology or None,
            ))

        return relationships


class ModelToReactFlowConverter:
    """Converts C4Model entities to React Flow node/edge format."""

    @staticmethod
    def convert(model: C4Model) -> tuple[list[ReactFlowNode], list[ReactFlowEdge]]:
        nodes = [
            ReactFlowNode(
                id=element.id,
                type="c4",
                data={
                    "label": element.name,
                    "elementType": element.type,
                    "technology": element.technology,
                    "description": element.description,
                    "level": model.level,
                },
            )
            for element in model.elements
        ]

        edges = [
            ReactFlowEdge(
                id=f"{rel.source_id}-{rel.target_id}",
                source=rel.source_id,
                target=rel.target_id,
                label=rel.description,
                data={"technology": rel.technology} if rel.technology else {},
            )
            for rel in model.relationships
        ]

        return nodes, edges
