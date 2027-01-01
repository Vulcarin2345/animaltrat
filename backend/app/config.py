"""Configuración por variables de entorno (y backend/.env si existe)."""
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")


def _env(name: str, default: str = "") -> str:
    # Admite comentarios al final de la línea en el .env y valores vacíos.
    return os.getenv(name, "").strip() or default


@dataclass
class Settings:
    env: str = field(default_factory=lambda: _env("ENV", "prod"))
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", f"sqlite:///{BACKEND_DIR / 'animaltrat.db'}"))
    media_dir: Path = field(default_factory=lambda: Path(_env("MEDIA_DIR", str(BACKEND_DIR / "media"))))
    jwt_secret: str = field(default_factory=lambda: _env("JWT_SECRET"))
    phone_pepper: str = field(default_factory=lambda: _env("PHONE_PEPPER"))
    ine_key: str = field(default_factory=lambda: _env("INE_ENCRYPTION_KEY"))
    cors_origins: list[str] = field(
        default_factory=lambda: [o.strip().rstrip("/") for o in _env("CORS_ORIGINS").split(",") if o.strip() and o.strip() != "*"]
    )
    otp_provider: str = field(default_factory=lambda: _env("OTP_PROVIDER", "console"))
    ffmpeg_bin: str = field(default_factory=lambda: _env("FFMPEG_BIN", "ffmpeg"))
    ffprobe_bin: str = field(default_factory=lambda: _env("FFPROBE_BIN", "ffprobe"))
    session_days: int = 14
    max_video_bytes: int = 300 * 1024 * 1024
    max_image_bytes: int = 15 * 1024 * 1024
    max_chunk_bytes: int = 8 * 1024 * 1024

    @property
    def is_dev(self) -> bool:
        return self.env == "dev"

    def __post_init__(self) -> None:
        if self.is_dev:
            # Valores solo para desarrollo; en producción se exigen secretos propios.
            self.jwt_secret = self.jwt_secret or "dev-only-jwt-secret-not-for-production"
            self.phone_pepper = self.phone_pepper or "dev-only-phone-pepper"
        else:
            if len(self.jwt_secret) < 32 or len(self.phone_pepper) < 32:
                raise RuntimeError("En producción define JWT_SECRET y PHONE_PEPPER (32+ caracteres).")
            if self.otp_provider == "console":
                raise RuntimeError("OTP_PROVIDER=console solo se permite con ENV=dev.")


settings = Settings()
