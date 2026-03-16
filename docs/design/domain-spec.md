# Spec-Driven Domain (DDD): ScupeTracer

> **Versión:** 1.0
> **Dominio principal:** Ingeniería Inversa de Software e IA Local

---

Spec-Driven Domain (DDD): ScupeTracer
Versión: 1.0
Proyecto: ScupeTracer
Dominio Principal: Ingeniería Inversa de Software e IA Local

## 1. Lenguaje Ubicuo (Ubiquitous Language)

Para que el equipo hable el mismo idioma, definimos los términos clave del dominio:

- **Proyecto (Project):** La unidad raíz analizada. Es el "todo" que contiene los niveles C4.
- **Escupida (Spit):** El proceso de transformación de metadatos de archivos a una representación arquitectónica válida.
- **Profundización (Drill-down):** Acción de navegar de una abstracción superior a una inferior (ej. de Sistema a Contenedor).
- **Esqueleto (Skeleton):** Resumen de metadatos (nombres, imports, estructura) enviado al LLM para evitar saturación de contexto.
- **Elemento C4 (C4Element):** Cualquier entidad en el mapa (Persona, Sistema, Contenedor, Componente).
- **Relación (Relationship):** Vínculo direccional entre dos elementos que indica dependencia o flujo.
- **Espacio de Trabajo (Workspace):** El estado actual del lienzo, incluyendo la posición de los nodos y el nivel de zoom.

## 2. Diseño Estratégico (Bounded Contexts)

### 2.1. Contexto de Descubrimiento (Discovery Context)

- **Responsabilidad:** Interactuar con el sistema de archivos local y extraer el "Esqueleto".
- **Entidades:** FileTree, ConfigFile.
- **Servicios de Dominio:** FileSystemScanner (lee rutas), MetadataExtractor (filtra imports y firmas).

### 2.2. Contexto de Modelado (Modeling Context - Core Domain)

- **Responsabilidad:** El "Cerebro". Traducir el esqueleto en modelos C4 lógicos usando el LLM.
- **Entidades:** C4Model, Layer.
- **Objetos de Valor (Value Objects):** DSLCode (Structurizr DSL), ArchitectureInference.
- **Servicio de Dominio:** InferenceService (Orquesta el prompt hacia Qwen2.5-Coder).

### 2.3. Contexto de Visualización (Visualization Context)

- **Responsabilidad:** Mapear el modelo lógico a elementos visuales de React Flow.
- **Entidades:** Node, Edge.
- **Agregado:** Canvas.
- **Servicio de Dominio:** LayoutEngine (Calcula posiciones automáticas para evitar el "espagueti").

## 3. Diseño Táctico (Objetos del Dominio)

### 3.1. Agregado: Workspace (Raíz)

El Workspace es el centro de la consistencia.

- **ID:** Path absoluto del proyecto.
- **Propiedades:** ProjectMetadata, CurrentLevel (Context, Container, etc.).
- **Invariantes:**
  - Un nivel inferior no puede existir sin su padre (ej. un Componente debe pertenecer a un Contenedor).
  - Las relaciones deben ser consistentes entre niveles (si A usa B en Nivel 2, sus hijos en Nivel 3 deben mantener esa lógica).

### 3.2. Entidades Clave

**C4Element:**
- Identity: UUID único generado por el path o firma del código.
- Attributes: Tecnología (tech), tipo (Person, System, etc.), descripción.

**Connection:**
- Source: ID del elemento origen.
- Target: ID del elemento destino.
- Description: Acción (ej. "Realiza peticiones API").

## 4. Reglas de Negocio (Domain Rules)

- **Regla de Privacidad:** Ninguna entidad de dominio debe permitir la serialización de contenido de archivo completo hacia fuera del localhost.
- **Regla de Lazy-Loading:** La creación de entidades Component (Nivel 3) solo se permite si el Container padre ha sido previamente "escarbado" (drill-down).
- **Regla de Consistencia DSL:** Toda inferencia exitosa del LLM debe validarse contra una gramática mínima de Structurizr antes de ser aceptada por el dominio.

## 5. Eventos de Dominio (Domain Events)

- **InitialProjectScanned:** Disparado cuando el backend termina de leer la raíz.
- **ArchitectureSpitCompleted:** Disparado cuando el LLM devuelve el DSL y se ha transformado en JSON.
- **DrillDownRequested:** Disparado cuando el usuario interactúa para profundizar en un nodo.
- **DriftDetected:** Disparado si el código local cambia y el modelo actual ya no coincide.

## 6. Mapa de Contexto (Context Map)

```mermaid
graph TD
    Discovery[Contexto de Descubrimiento] -- "Proporciona Esqueleto" --> Modeling[Contexto de Modelado]
    Modeling -- "Proporciona DSL/JSON" --> Visualization[Contexto de Visualización]
    Visualization -- "Solicita Profundización" --> Discovery

    subgraph Core_Domain
        Modeling
    end

    subgraph Supporting_Domain
        Discovery
        Visualization
    end
```

## 7. Interfaces de Repositorio (Proyectadas)

```python
# Definición conceptual de los puertos de salida
class WorkspaceRepository:
    def get_by_path(path: str) -> Workspace: ...
    def save(workspace: Workspace) -> None: ...

class InferenceEngine:
    def generate_c4_model(skeleton: Skeleton, level: int) -> DSLCode: ...
```
