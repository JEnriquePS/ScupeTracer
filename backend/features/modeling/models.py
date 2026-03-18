import re
from enum import IntEnum
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field


class C4Level(IntEnum):
    CONTEXT = 1
    CONTAINER = 2
    COMPONENT = 3
    CODE = 4


class C4ElementType(str):
    PERSON = "Person"
    SOFTWARE_SYSTEM = "SoftwareSystem"
    CONTAINER = "Container"
    COMPONENT = "Component"


# Use string literals directly since C4ElementType isn't a proper Enum
C4ElementTypeValues = {"Person", "SoftwareSystem", "Container", "Component"}


class C4Element(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: str  # UUID as string for React Flow compatibility
    name: str
    type: str  # C4ElementType value
    technology: str | None = None
    description: str = ""


class C4Relationship(BaseModel):
    model_config = ConfigDict(frozen=True)
    source_id: str
    target_id: str
    description: str = ""
    technology: str | None = None


class C4Model(BaseModel):
    model_config = ConfigDict(frozen=True)
    level: C4Level
    elements: list[C4Element]
    relationships: list[C4Relationship]


class DSLCode(BaseModel):
    """Value Object wrapping a Structurizr DSL string with validation logic."""
    model_config = ConfigDict(frozen=True)
    raw: str

    def validate_grammar(self) -> bool:
        """
        Minimal Structurizr DSL grammar validation.
        Rules:
        1. Must contain 'workspace' and 'model'
        2. Curly braces must be balanced
        3. Must have at least one element definition
        """
        text = self.raw.strip()
        if not text:
            return False
        if "workspace" not in text.lower():
            return False
        if "model" not in text.lower():
            return False

        # Check brace balance
        depth = 0
        for char in text:
            if char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
            if depth < 0:
                return False
        if depth != 0:
            return False

        # Must have at least one C4 element keyword
        element_keywords = ["person", "softwareSystem", "container", "component"]
        text_lower = text.lower()
        if not any(kw.lower() in text_lower for kw in element_keywords):
            return False

        return True

    def strip_markdown(self) -> "DSLCode":
        """Remove markdown code fences that LLMs often add."""
        raw = self.raw.strip()
        # Remove ```structurizr ... ``` or ``` ... ```
        raw = re.sub(r"^```(?:structurizr|dsl)?\s*\n?", "", raw, flags=re.MULTILINE)
        raw = re.sub(r"\n?```\s*$", "", raw, flags=re.MULTILINE)
        return DSLCode(raw=raw.strip())


class ArchitectureInference(BaseModel):
    model_config = ConfigDict(frozen=True)
    dsl: DSLCode
    model: C4Model


# React Flow compatible output types
class ReactFlowNode(BaseModel):
    id: str
    type: str = "c4"
    position: dict = Field(default_factory=lambda: {"x": 0, "y": 0})
    data: dict  # C4NodeData shape: {label, elementType, technology, description, level}


class ReactFlowEdge(BaseModel):
    id: str
    source: str
    target: str
    label: str = ""
    data: dict = Field(default_factory=dict)


# Request/Response schemas
class SpitRequest(BaseModel):
    skeleton: dict  # Skeleton JSON from discovery
    level: C4Level = C4Level.CONTEXT
    model: str | None = None  # overrides settings.ollama_model if provided


class DrillDownRequest(BaseModel):
    workspace_id: str
    container_id: str
    current_level: C4Level = C4Level.CONTAINER
    model: str | None = None


class SpitResponse(BaseModel):
    nodes: list[ReactFlowNode]
    edges: list[ReactFlowEdge]
    dsl: str
