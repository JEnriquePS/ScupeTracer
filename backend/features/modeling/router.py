import asyncio
import json
import logging
import subprocess

import httpx
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from sse_starlette.sse import EventSourceResponse

from features.discovery.models import Skeleton
from fastapi import HTTPException
from pydantic import BaseModel
from features.modeling.models import (
    C4Level, DrillDownRequest, SpitRequest, SpitResponse, DSLCode,
)
from features.modeling.service import InferenceService, ModelToReactFlowConverter, DSLToModelConverter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/modeling", tags=["modeling"])

_inference = InferenceService()


@router.get("/models")
async def list_models():
    """Return available Ollama models."""
    try:
        result = subprocess.run(
            ["ollama", "list"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        lines = result.stdout.strip().splitlines()
        # Skip header line "NAME  ID  SIZE  MODIFIED"
        models = []
        for line in lines[1:]:
            parts = line.split()
            if parts:
                models.append(parts[0])  # just the model name
        return {"models": models}
    except (subprocess.TimeoutExpired, FileNotFoundError):
        return {"models": []}


@router.get("/test-stream")
async def test_stream():
    """Debug endpoint — streams 5 fake tokens immediately, no LLM needed."""
    async def gen():
        for i in range(5):
            await asyncio.sleep(0.3)
            yield json.dumps({"type": "token", "content": f"token{i} "})
        yield json.dumps({"type": "done", "nodes": [], "edges": [], "dsl": "test"})

    return EventSourceResponse(gen())


@router.post("/spit", response_model=SpitResponse)
async def spit_architecture(request: SpitRequest) -> SpitResponse:
    """
    Generate C4 architecture from a project skeleton using local LLM inference.

    This is the core 'Spit' operation — transforms skeleton metadata into
    a C4 architectural model rendered as React Flow nodes and edges.
    """
    logger.info("SpitRequested: level=%s", request.level)

    inference = await _inference.generate_c4_model(request.skeleton, request.level, request.model)
    nodes, edges = ModelToReactFlowConverter.convert(inference.model)

    logger.info(
        "ArchitectureSpitCompleted: elements=%d relationships=%d",
        len(nodes),
        len(edges),
    )

    return SpitResponse(nodes=nodes, edges=edges, dsl=inference.dsl.raw)


@router.post("/spit-stream")
async def spit_architecture_stream(request: SpitRequest):
    """Stream C4 architecture generation via SSE so the UI can show live token progress."""
    logger.info("SpitStreamRequested: level=%s", request.level)

    async def event_generator():
        async for event in _inference.stream_c4_model(
            request.skeleton, request.level, request.model
        ):
            yield json.dumps(event)

    return EventSourceResponse(event_generator())


@router.post("/drilldown", response_model=SpitResponse)
async def drilldown(request: DrillDownRequest) -> SpitResponse:
    """
    Drill down into a specific container to reveal its internal components.

    Enforces the Lazy-Loading domain rule: component level is only generated
    on explicit drill-down action.
    """
    logger.info("DrillDownRequested: container_id=%s", request.container_id)

    # For MVP: use workspace_id as project path to reload skeleton
    # In Phase 5 this will use a workspace cache
    from pathlib import Path
    from features.discovery.service import FileSystemScanner, MetadataExtractor

    if not Path(request.workspace_id).exists():
        from core.errors import WorkspaceNotFoundError
        raise WorkspaceNotFoundError(request.workspace_id)

    scanner = FileSystemScanner()
    extractor = MetadataExtractor()
    file_tree = scanner.scan(request.workspace_id)
    skeleton = extractor.extract(file_tree)
    skeleton_dict = skeleton.model_dump()

    # Find container name from ID (simplified for MVP — Phase 5 will cache this)
    container_name = request.container_id.split("-")[0] if request.container_id else "Container"
    container_tech = ""

    inference = await _inference.generate_drilldown(
        skeleton_dict,
        request.container_id,
        container_name,
        container_tech,
        request.current_level,
        request.model,
    )
    nodes, edges = ModelToReactFlowConverter.convert(inference.model)

    logger.info("DrillDownCompleted: components=%d", len(nodes))
    return SpitResponse(nodes=nodes, edges=edges, dsl=inference.dsl.raw)


class ParseDSLRequest(BaseModel):
    dsl: str
    level: C4Level = C4Level.CONTEXT


@router.post("/parse-dsl", response_model=SpitResponse)
async def parse_dsl(request: ParseDSLRequest) -> SpitResponse:
    """Parse raw Structurizr DSL and return React Flow nodes/edges. No LLM needed."""
    dsl = DSLCode(raw=request.dsl).strip_markdown()
    if not dsl.validate_grammar():
        raise HTTPException(status_code=422, detail="Invalid DSL: grammar validation failed")
    c4_model = DSLToModelConverter.convert(dsl, request.level)
    nodes, edges = ModelToReactFlowConverter.convert(c4_model)
    return SpitResponse(nodes=nodes, edges=edges, dsl=dsl.raw)


@router.get("/health")
async def modeling_health():
    """Check Ollama connectivity and model availability."""
    from config import settings
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(f"{settings.ollama_base_url}/api/tags", timeout=3)
            models = resp.json().get("models", [])
            model_names = [m.get("name", "") for m in models]
            target_available = any(settings.ollama_model in name for name in model_names)
            return {
                "ollama": "connected",
                "model": settings.ollama_model,
                "model_available": target_available,
                "available_models": model_names,
            }
    except Exception as e:
        return {"ollama": "disconnected", "error": str(e)}
