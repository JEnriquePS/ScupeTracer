from fastapi import Request
from fastapi.responses import JSONResponse


class ScupeTracerError(Exception):
    """Base exception for all ScupeTracer domain errors."""
    def __init__(self, message: str, code: str = "SCUPE_ERROR"):
        self.message = message
        self.code = code
        super().__init__(message)


class DiscoveryError(ScupeTracerError):
    """Raised when file system scanning fails."""
    def __init__(self, message: str):
        super().__init__(message, code="DISCOVERY_ERROR")


class PathSecurityError(DiscoveryError):
    """Raised when a path violates security constraints (traversal, system paths)."""
    def __init__(self, path: str):
        super().__init__(f"Access denied to path: {path}")
        self.code = "PATH_SECURITY_ERROR"


class InferenceError(ScupeTracerError):
    """Raised when LLM inference fails or returns invalid DSL."""
    def __init__(self, message: str):
        super().__init__(message, code="INFERENCE_ERROR")


class DSLValidationError(InferenceError):
    """Raised when the LLM output fails DSL grammar validation."""
    def __init__(self, dsl_snippet: str):
        super().__init__(f"Invalid Structurizr DSL received from model")
        self.code = "DSL_VALIDATION_ERROR"
        self.dsl_snippet = dsl_snippet


class WorkspaceNotFoundError(ScupeTracerError):
    """Raised when a referenced workspace does not exist."""
    def __init__(self, workspace_id: str):
        super().__init__(f"Workspace not found: {workspace_id}", code="WORKSPACE_NOT_FOUND")


class OllamaConnectionError(ScupeTracerError):
    """Raised when Ollama server is not reachable."""
    def __init__(self):
        super().__init__("Ollama server is not reachable. Ensure it is running.", code="OLLAMA_UNAVAILABLE")


async def scupetracer_exception_handler(request: Request, exc: ScupeTracerError) -> JSONResponse:
    status_map = {
        "PATH_SECURITY_ERROR": 403,
        "WORKSPACE_NOT_FOUND": 404,
        "DSL_VALIDATION_ERROR": 422,
        "OLLAMA_UNAVAILABLE": 502,
        "INFERENCE_ERROR": 502,
        "DISCOVERY_ERROR": 422,
        "SCUPE_ERROR": 500,
    }
    status_code = status_map.get(exc.code, 500)
    return JSONResponse(
        status_code=status_code,
        content={"error": exc.code, "message": exc.message},
    )
