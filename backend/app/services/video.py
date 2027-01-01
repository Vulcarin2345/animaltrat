"""Validación y transcodificación de video con ffprobe/ffmpeg (listas de argumentos, sin shell)."""
import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

from ..config import settings

MIN_SECONDS = 59.5
MAX_SECONDS = 91.0
PROBE_TIMEOUT = 60
TRANSCODE_TIMEOUT = 15 * 60
# El archivo es de un tercero: ffmpeg solo puede leer archivos locales.
INPUT_GUARD = ["-protocol_whitelist", "file"]
SCALE = (
    "scale='if(gte(iw,ih),-2,trunc(min(720,iw)/2)*2)':'if(gte(iw,ih),trunc(min(720,ih)/2)*2,-2)',format=yuv420p"
)


class MediaError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass
class VideoInfo:
    duration_s: float
    width: int
    height: int


def ffmpeg_available() -> bool:
    return bool(shutil.which(settings.ffmpeg_bin) and shutil.which(settings.ffprobe_bin))


def _run(args: list[str], timeout: int) -> subprocess.CompletedProcess:
    try:
        result = subprocess.run(args, capture_output=True, timeout=timeout, check=False, stdin=subprocess.DEVNULL)
    except FileNotFoundError:
        raise MediaError("ffmpeg_no_disponible") from None
    except subprocess.TimeoutExpired:
        raise MediaError("tiempo_agotado") from None
    return result


def probe(path: Path) -> VideoInfo:
    result = _run(
        [settings.ffprobe_bin, "-v", "error", *INPUT_GUARD, "-show_entries",
         "format=duration:stream=codec_type,width,height", "-of", "json", str(path)],
        PROBE_TIMEOUT,
    )
    if result.returncode != 0:
        raise MediaError("video_invalido")
    try:
        data = json.loads(result.stdout)
        stream = next(s for s in data.get("streams", []) if s.get("codec_type") == "video")
        width, height = int(stream["width"]), int(stream["height"])
    except (StopIteration, KeyError, ValueError):
        raise MediaError("sin_pista_de_video") from None
    try:
        duration = float(data["format"]["duration"])
    except (KeyError, ValueError):
        # TODO: WebM de MediaRecorder puede venir sin duración en la cabecera.
        raise MediaError("duracion_desconocida") from None
    return VideoInfo(duration, width, height)


def validate(path: Path) -> VideoInfo:
    info = probe(path)
    if info.duration_s < MIN_SECONDS:
        raise MediaError("video_muy_corto")
    if info.duration_s > MAX_SECONDS:
        raise MediaError("video_muy_largo")
    return info


def transcode(source: Path, target: Path, poster: Path) -> VideoInfo:
    validate(source)
    result = _run(
        [settings.ffmpeg_bin, "-nostdin", "-y", "-v", "error", *INPUT_GUARD, "-i", str(source),
         "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1",
         "-vf", SCALE, "-fpsmax", "30", "-c:v", "libx264", "-preset", "medium", "-profile:v", "high",
         "-crf", "27", "-maxrate", "1800k", "-bufsize", "3600k", "-g", "60",
         "-c:a", "aac", "-b:a", "96k", "-ac", "1", "-movflags", "+faststart", "-t", "91", str(target)],
        TRANSCODE_TIMEOUT,
    )
    if result.returncode != 0:
        raise MediaError("error_transcodificacion")
    info = validate(target)  # se revisa lo realmente decodificado, no solo la cabecera original
    result = _run(
        [settings.ffmpeg_bin, "-nostdin", "-y", "-v", "error", *INPUT_GUARD, "-ss", "3", "-i", str(target),
         "-frames:v", "1", "-vf", "scale=-2:480", str(poster)],
        PROBE_TIMEOUT,
    )
    if result.returncode != 0 or not poster.exists():
        raise MediaError("error_poster")
    return info
