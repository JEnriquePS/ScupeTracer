# ADR-001: Modelo de IA seleccionable por el usuario en runtime

**Estado:** Accepted
**Fecha:** 2026-03-15
**Autores:** Equipo ScupeTracer

---

## Contexto

El Design Doc original de ScupeTracer especificó `Qwen2.5-Coder:7b` como el modelo de inferencia por una razón técnica concreta: su alta precisión en la generación de sintaxis estructurada (Structurizr DSL) y su comprensión de patrones de diseño de software.

Sin embargo, al momento de la implementación se identificaron dos realidades operativas:

1. No todos los usuarios tendrán `qwen2.5-coder:7b` instalado localmente.
2. Los usuarios tienen modelos distintos disponibles (e.g., `llama3.2:3b`, `gpt-oss:20b`) con diferentes trade-offs de velocidad vs. calidad.
3. Forzar un único modelo viola el principio de **Local-First** de ScupeTracer: el usuario controla su entorno completo.

## Decisión

Se agrega un selector de modelo en la interfaz de usuario que:

1. Consulta `ollama list` via el endpoint `GET /api/modeling/models` para listar los modelos disponibles localmente.
2. Permite al usuario elegir el modelo antes de ejecutar una "Spit" (inferencia arquitectónica).
3. El modelo seleccionado se envía en cada request de inferencia (`SpitRequest.model`, `DrillDownRequest.model`).
4. Si no se selecciona un modelo explícito, se usa el valor de `settings.ollama_model` como fallback (por defecto `qwen2.5-coder:7b`).

## Alternativas consideradas

### A. Mantener el modelo fijo en configuración (`config.py`)
- **Ventaja:** Simplicidad, el equipo puede recomendar el mejor modelo.
- **Desventaja:** Requiere reiniciar el servidor para cambiar de modelo. Mala DX para usuarios que experimentan.

### B. Variable de entorno por sesión (`.env`)
- **Ventaja:** Sin cambios en la UI, solo configuración.
- **Desventaja:** No es UX amigable. El usuario técnico lo entendería, pero el usuario general no.

### C. Selector en UI con lista dinámica de Ollama (Elegida)
- **Ventaja:** UX intuitivo. Refleja la realidad del entorno local del usuario. No requiere conocimiento de archivos de configuración.
- **Desventaja:** Introduce una llamada adicional a `ollama list` al cargar la UI. Aceptable dado que es local y rápida (<100ms).

## Consecuencias

**Positivas:**
- El producto funciona out-of-the-box con cualquier modelo Ollama instalado.
- El usuario puede comparar la calidad de salida entre modelos sin reiniciar nada.
- Reduces la barrera de entrada al no exigir un modelo específico.

**Negativas / Riesgos:**
- Modelos pequeños (e.g., `llama3.2:3b`) pueden generar DSL de menor calidad o con más errores de validación, activando más reintentos.
- La UI no advierte al usuario sobre la calidad esperada por modelo — queda para una iteración futura (podría añadirse un tooltip con advertencia para modelos < 7B params).

## Notas de implementación

- `InferenceService._get_llm(model)` instancia un `ChatOllama` con el modelo solicitado. Si coincide con el modelo por defecto, reutiliza la instancia existente (evita instanciación redundante).
- `GET /api/modeling/models` usa `subprocess.run(["ollama", "list"])` — no requiere la API REST de Ollama, funciona aunque el servidor esté en un estado parcial.
- El modelo seleccionado **no se persiste** entre sesiones en esta versión — se resetea al recargar la página. Persistencia en `localStorage` queda como mejora futura.
