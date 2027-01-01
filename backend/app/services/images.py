"""Imágenes: orientación EXIF, sin metadatos, WebP q80 de máximo 1600 px."""
import io
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from .video import MediaError

Image.MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_FORMATS = ("JPEG", "PNG", "WEBP")


def to_webp(source: Path | bytes, max_side: int = 1600) -> tuple[bytes, int, int]:
    try:
        stream = io.BytesIO(source) if isinstance(source, bytes) else source
        with Image.open(stream, formats=ALLOWED_FORMATS) as original:
            if original.width * original.height > Image.MAX_IMAGE_PIXELS:
                raise MediaError("imagen_demasiado_grande")
            img = ImageOps.exif_transpose(original)
            img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
            img.thumbnail((max_side, max_side))
            out = io.BytesIO()
            # Sin exif/icc/xmp: no se copian metadatos (incluido GPS).
            img.save(out, "WEBP", quality=80, exif=b"", icc_profile=None, xmp=b"")
            return out.getvalue(), img.width, img.height
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise MediaError("imagen_invalida") from None


def sniff(head: bytes) -> str | None:
    """'image' o 'video' según los bytes mágicos; None si no se admite."""
    if head.startswith(b"\xff\xd8\xff") or head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image"
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        return None if brand in (b"heic", b"heix", b"mif1", b"avif") else "video"  # mp4 / mov / 3gp
    if head.startswith(b"\x1a\x45\xdf\xa3"):  # webm / mkv
        return "video"
    return None
