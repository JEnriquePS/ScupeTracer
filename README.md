# ScupeTracer

> Arquitectura que no miente — plataforma de ingeniería inversa arquitectónica Local-First.

Visualiza la arquitectura real de tus proyectos de software usando el modelo C4, con procesamiento 100% local mediante Ollama.

## Prerequisites

- [Ollama](https://ollama.ai) installed and running
- `ollama pull qwen2.5-coder:7b`
- Python 3.11+
- Node.js 20+

## Quick Start

**Backend:**
```bash
cd backend
pip install uv
uv sync
uv run uvicorn main:app --reload
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Architecture

ScupeTracer follows Slice + Clean Architecture with 3 bounded contexts:

- **Discovery**: Scans the file system and extracts metadata
- **Modeling** (Core Domain): Generates C4 architecture via local LLM inference
- **Visualization**: Maps C4 models to interactive React Flow canvas
