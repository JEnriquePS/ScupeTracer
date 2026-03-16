from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from core.errors import ScupeTracerError, scupetracer_exception_handler
from features.discovery.router import router as discovery_router
from features.modeling.router import router as modeling_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: verify Ollama connectivity
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(f"{settings.ollama_base_url}/api/tags", timeout=5)
            resp.raise_for_status()
        print(f"✓ Ollama connected at {settings.ollama_base_url}")
    except Exception:
        print(f"⚠ Ollama not reachable at {settings.ollama_base_url} — inference will fail")
    yield


app = FastAPI(
    title="ScupeTracer API",
    description="Local-first architectural reverse engineering engine",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_exception_handler(ScupeTracerError, scupetracer_exception_handler)

app.include_router(discovery_router)
app.include_router(modeling_router)


@app.get("/api/health")
async def health():
    ollama_status = "disconnected"
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(f"{settings.ollama_base_url}/api/tags", timeout=3)
            if resp.status_code == 200:
                ollama_status = "connected"
    except Exception:
        pass
    return {"status": "ok", "ollama": ollama_status, "model": settings.ollama_model}
