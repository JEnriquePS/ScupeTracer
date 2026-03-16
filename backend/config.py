from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5-coder:7b"
    max_file_size_kb: int = 500
    scan_timeout_seconds: int = 30
    max_scan_depth: int = 6
    max_scan_files: int = 2000
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
