from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Application settings loaded from environment variables.
    Never hardcode secrets here -- values come from .env (local)
    or the host platform's environment variable configuration.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    environment: str = "development"
    frontend_origin: str = "http://localhost:3000"

    supabase_url: str = ""
    supabase_service_role_key: str = ""

    # Path/command used to invoke FFmpeg. Defaults to assuming it's on
    # PATH; override if you installed it somewhere the backend can't
    # find automatically.
    ffmpeg_path: str = "ffmpeg"

    # Used for Milestone 5 transcription (OpenAI Whisper API).
    openai_api_key: str = ""


settings = Settings()
