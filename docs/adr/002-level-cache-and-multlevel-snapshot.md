# ADR-002: Level cache y formato de snapshot multi-nivel (v2)

**Estado:** Accepted
**Fecha:** 2026-03-16
**Autores:** Equipo ScupeTracer

---

## Contexto

Dos problemas relacionados motivaron esta decisión:

1. **Pérdida de render al navegar entre niveles.** El hook `useWorkspace()` descartaba los nodos y aristas al navegar entre niveles C4. Ir de Component → Container (Back) o de Context → Container (drill-down ya visitado) re-invocaba al LLM innecesariamente, añadiendo 20-60 segundos de espera.

2. **Snapshot v1 de un solo nivel.** El formato `RenderSnapshot` (v1) almacenaba solo el nivel activo al momento del export. Importar un diagrama completo de 4 niveles requería subir 4 archivos separados sin ninguna forma de agruparlos en un solo export.

Además, en este mismo sprint se implementó el **Level 4 (Code)** — drill-down desde Component hasta clases e interfaces — completando los 4 niveles del C4 model (Context, Container, Component, Code).

---

## Decisión

### 1. Level cache en el hook (`useWorkspace`)

Se agrega estado `levelCache: Partial<Record<C4Level, LevelData>>` donde `LevelData = { nodes, edges, dsl }`.

- **`applyResponse`** escribe al cache cada vez que el LLM genera un nivel (ya sea via spit-stream o drilldown).
- **`requestDrillDown`** consulta el cache antes de llamar al backend. Si el nivel ya existe, lo restaura instantáneamente (cache-first).
- **`navigateBack`** y **`navigateTo`** restauran el nivel anterior desde cache sin LLM.
- **`initializeWorkspace`** resetea el cache al iniciar un nuevo proyecto.

### 2. Snapshot v2 (multi-nivel)

```typescript
interface RenderSnapshotV2 {
  version: 2
  projectPath: string
  exportedAt: string
  currentLevel: C4Level
  levels: Partial<Record<C4Level, { nodes: C4Node[]; edges: C4Edge[]; dsl: string }>>
}
```

El botón Export exporta **todos los niveles cacheados** en un solo archivo v2. El import modal ofrece dos tabs:

- **Tab "Archivo único"**: importa un v2 y restaura el cache completo.
- **Tab "Por niveles"**: importa hasta 4 archivos v1 independientes (uno por nivel) y construye el cache.

### 3. Level 4 (Code)

- Backend: nuevo prompt `c4_code_level.txt`, `C4Level.CODE = 4` en `models.py`, `DrillDownRequest.current_level` para distinguir qué prompt usar.
- Frontend: `C4Level.CODE = 4` en `types.ts`, layout `LR` (igual que Component), breadcrumb actualizado.

---

## Alternativas consideradas

### A. Persistir el cache en localStorage

- **Descartada**: los nodos de ReactFlow incluyen posiciones calculadas (números de punto flotante) y referencias a objetos grandes. Con 4 niveles de un proyecto mediano se podría superar el límite de ~5MB de localStorage. Además, la escritura es síncrona y bloquea el hilo principal.

### B. Cache en el backend (workspace cache — Phase 5 TODO)

- Existe un TODO en `router.py` para implementar un workspace cache del lado del servidor que evite re-escanear el filesystem en cada drilldown.
- **Descartada para este sprint**: añade complejidad de servidor, estado mutable en el backend, y latencia de red. El frontend ya tiene toda la información necesaria en memoria para las sesiones activas.

### C. Mantener snapshot v1 y solo agregar import multi-file

- **Descartada**: obliga al usuario a gestionar 4 archivos para compartir un diagrama completo. La experiencia es inferior y el formato no evoluciona.

---

## Consecuencias

**Positivas:**
- Drill-down y navegación Back son instantáneos si el nivel ya fue generado en la sesión.
- El export produce un único archivo autocontenido con todos los niveles disponibles.
- El import soporta tanto archivos v2 completos como colecciones de v1 para compatibilidad.
- Los 4 niveles C4 están completos — el modelo está feature-complete a nivel de profundidad.

**Negativas / Riesgos:**
- El cache vive en memoria del cliente: se pierde al refrescar. El export/import mitiga esto.
- Archivos v2 de proyectos grandes (4 niveles completos) pueden ser > 1MB. Aceptable para uso local.
- Si el usuario drilla en un contenedor distinto al segundo visit, el cache del nivel N puede no corresponder al elemento esperado. Documentado como limitación conocida — Phase 6 implementará cache por `containerId`.
