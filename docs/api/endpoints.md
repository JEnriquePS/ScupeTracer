# API Endpoints

Base URL: `http://localhost:8000`

## Discovery

### `POST /api/discovery/scan`
Escanea un directorio local y extrae metadatos arquitectónicos.

**Body:**
```json
{ "path": "/Users/you/my-project" }
```

**Response:**
```json
{
  "file_tree": { "root_path": "...", "total_files": 42, "directories": [...] },
  "skeleton": {
    "project_name": "my-project",
    "tech_stack": ["Python", "FastAPI", "React"],
    "modules": [...],
    "languages": ["python", "typescript"]
  }
}
```

**Errores:** `403` path de sistema, `422` path inválido/inexistente

---

## Modeling

### `POST /api/modeling/spit`
Genera un modelo C4 a partir del skeleton usando inferencia LLM local.

**Body:**
```json
{
  "skeleton": { ... },
  "level": 1,
  "model": "llama3.2:3b"
}
```

`level`: 1 = Context, 2 = Container, 3 = Component
`model`: opcional — si se omite, usa `settings.ollama_model`

**Response:**
```json
{
  "nodes": [{ "id": "...", "type": "c4", "data": { "label": "...", "elementType": "SoftwareSystem", "..." : "..." } }],
  "edges": [{ "id": "...", "source": "...", "target": "...", "label": "..." }],
  "dsl": "workspace \"MyProject\" { ... }"
}
```

---

### `POST /api/modeling/drilldown`
Genera componentes internos (Nivel 3) de un contenedor específico.

**Body:**
```json
{
  "workspace_id": "/Users/you/my-project",
  "container_id": "uuid-del-container",
  "model": "llama3.2:3b"
}
```

---

### `GET /api/modeling/models`
Lista los modelos Ollama disponibles localmente.

**Response:**
```json
{ "models": ["llama3.2:3b", "gpt-oss:20b"] }
```

---

### `GET /api/modeling/health`
Verifica conectividad con Ollama y disponibilidad del modelo configurado.

**Response:**
```json
{
  "ollama": "connected",
  "model": "qwen2.5-coder:7b",
  "model_available": false,
  "available_models": ["llama3.2:3b", "gpt-oss:20b"]
}
```

---

## Health

### `GET /api/health`
Estado general del servidor.

**Response:**
```json
{ "status": "ok", "ollama": "connected", "model": "qwen2.5-coder:7b" }
```
