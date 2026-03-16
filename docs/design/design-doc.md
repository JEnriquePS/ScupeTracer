# Design Doc: ScupeTracer

> **Estado:** Approved
> **Última actualización:** 2026-03-15
> **Fuente:** Documento de diseño original del equipo ScupeTracer

---

Design Doc: ScupeTracer 🚀

Estado: Approved

Última Actualización: 2026-03-15

1. Resumen (Abstract)

ScupeTracer es una plataforma de ingeniería inversa arquitectónica "Local-First" que permite a los desarrolladores visualizar la realidad de sus sistemas de software. Utilizando el modelo C4 y un motor de IA local, la herramienta descubre y "escupe" diagramas interactivos que permiten una profundización (drill-down) desde la visión global del sistema hasta la línea de código, garantizando privacidad absoluta.

2. Contexto (Background)

En entornos de desarrollo ágil, la documentación arquitectónica suele quedar obsoleta rápidamente, convirtiéndose en una representación de "deseos" en lugar de la realidad técnica. ScupeTracer soluciona la "deriva arquitectónica" extrayendo la estructura directamente del código fuente, eliminando la carga manual de documentar y los riesgos de seguridad al procesar datos sensibles en la nube.

3. Objetivos y No-Objetivos (Goals & Non-Goals)

3.1. Objetivos (Goals)

Visualización Jerárquica: Implementar navegación jerárquica en los 4 niveles del modelo C4.

Privacidad Total: Procesamiento 100% local mediante Ollama (0% Cloud).

Fidelidad Técnica: Reflejar la estructura real del repositorio en tiempo real.

Análisis Bajo Demanda: Optimizar el rendimiento mediante la carga diferida (lazy loading) de componentes.

3.2. No-Objetivos (Non-Goals)

No es un entorno de edición de código (IDE).

No realiza monitoreo de rendimiento en tiempo de ejecución (APM).

No gestiona el despliegue de infraestructura o contenedores.

4. Diseño Propuesto (Proposed Design)

4.1. Arquitectura del Sistema

El sistema se compone de una triada local:

Frontend (React 19): Interfaz de usuario y motor de grafos interactivos.

Backend (FastAPI): Analista de archivos y orquestador de prompts.

Inferencia (Ollama + Qwen2.5-Coder:7b): Cerebro encargado de la interpretación arquitectónica.

4.2. Estrategia de IA

Se utiliza Qwen2.5-Coder:7b debido a su alta precisión en la generación de sintaxis estructurada y comprensión de patrones de diseño. El backend genera un "Esqueleto" de metadatos (imports, nombres de clases) para que la IA infiera relaciones sin saturar su ventana de contexto.

5. Detalles Técnicos (Detailed Design)

5.1. Flujo de Datos ("The Spit Flow")

El usuario selecciona un directorio local.

El backend escanea el árbol de archivos y configuraciones (package.json, docker-compose.yml).

El LLM genera el modelo inicial (Niveles 1 y 2).

Al profundizar en un contenedor, el sistema escanea subcarpetas específicas para poblar el Nivel 3.

5.2. Stack Tecnológico

Frontend: React 19, Tailwind CSS 4, React Flow, Lucide Icons.

Backend: Python 3.11+, FastAPI, LangChain.

Inferencia: Ollama (Local Server).

6. Alternativas Consideradas

Cloud LLMs (OpenAI/Gemini): Descartados por riesgos de privacidad y costo de tokens.

Mermaid.js: Descartado para la visualización principal por su falta de interactividad profunda y eventos de zoom dinámicos en comparación con React Flow.

7. Seguridad y Privacidad

La aplicación opera exclusivamente en localhost. El acceso a archivos está restringido al ámbito del proyecto seleccionado por el usuario, cumpliendo con los estándares de seguridad para código fuente propietario.

Apéndice: Diagrama de Secuencia

```
sequenceDiagram
    participant U as Usuario
    participant F as React UI (ScupeTracer)
    participant B as FastAPI Backend
    participant LLM as Qwen2.5-Coder (Local)

    U->>F: Selecciona Carpeta Local
    F->>B: Envía Ruta Autorizada
    B->>B: Genera Skeleton del Proyecto
    B->>LLM: Inferencia Niveles 1 y 2
    LLM-->>B: Retorna DSL Arquitectónico
    B-->>F: JSON de Nodos (React Flow)
    F->>F: Renderiza Mapa Global
    U->>F: Doble Click (Profundizar)
    F->>B: Solicita Análisis Nivel 3
    B-->>F: Actualiza Sub-grafo de Componentes
```

Firmado: El equipo de ScupeTracer - "Arquitectura que no miente".
