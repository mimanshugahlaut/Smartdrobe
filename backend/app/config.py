from pydantic_settings import BaseSettings
from typing import List
import os


class Settings(BaseSettings):
    # ML Mode
    USE_MOCK_MODELS: bool = True

    # Supabase
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "wardrobe-images"

    # OpenWeatherMap
    OPENWEATHER_API_KEY: str = ""

    # HuggingFace
    HUGGINGFACE_TOKEN: str = ""
    TRYON_SPACE_URL: str = "https://yisol-idm-vton.hf.space"

    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    CORS_ORIGINS: List[str] = [
        "http://localhost:8081",
        "exp://localhost:8081",
        "http://localhost:3000",
    ]

    # Paths
    ML_WEIGHTS_DIR: str = os.path.join(os.path.dirname(__file__), "ml", "weights")

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
