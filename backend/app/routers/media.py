"""Subida reanudable por partes y proceso en segundo plano.

Para escalar: cambiar BackgroundTasks por arq/RQ encolando `process_media(media_id)`;
la función no depende de la petición web.
"""
import logging
import shutil
import threading
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..config import settings
from ..db import SessionLocal, get_db
from ..models import Listing, ListingMedia, Media, Post, SellerVerification, User
from ..schemas import MediaStatusOut, UploadIn
from ..security import ROLE_RANK, current_user, limited_user, optional_user
from ..services import images, video
from .marketplace import visible_filter

router = APIRouter(prefix="/api", tags=["archivos"])
log = logging.getLogger("animaltrat")
_worker = threading.Semaphore(1)  # una transcodificación a la vez
MAX_CHUNKS = 400
MAX_PENDING = 10


def chunks_dir(media_id: str):
    return settings.media_dir / "uploads" / media_id


def process_media(media_id: str) -> None:
    with _worker, SessionLocal() as db:
        media = db.get(Media, media_id)
        if not media or media.status != "procesando":
            return
        source = settings.media_dir / media.path
        out_dir = settings.media_dir / "processed"
        out_dir.mkdir(parents=True, exist_ok=True)
        try:
            if media.kind == "video":
                target, poster = out_dir / f"{media.id}.mp4", out_dir / f"{media.id}.jpg"
                info = video.transcode(source, target, poster)
                media.duration_s, media.width, media.height = info.duration_s, info.width, info.height
                media.poster_key = f"processed/{poster.name}"
            else:
                data, media.width, media.height = images.to_webp(source)
                target = out_dir / f"{media.id}.webp"
                target.write_bytes(data)
            media.path, media.bytes, media.status = f"processed/{target.name}", target.stat().st_size, "listo"
        except video.MediaError as exc:
            media.status, media.error_code, media.path = "error", exc.code, None
        except Exception:
            log.exception("Fallo al procesar el archivo %s", media_id)
            media.status, media.error_code, media.path = "error", "error_interno", None
        finally:
            source.unlink(missing_ok=True)  # el original (con metadatos) no se conserva
        db.commit()


def owned_upload(db: Session, upload_id: str, user: User) -> Media:
    media = db.get(Media, upload_id)
    if not media or media.owner_id != user.id:
        raise HTTPException(404, "Subida no encontrada")
    if media.status != "subiendo":
        raise HTTPException(409, "La subida ya se cerró")
    return media


def received(media_id: str) -> list[int]:
    folder = chunks_dir(media_id)
    return sorted(int(p.name) for p in folder.iterdir() if p.name.isdigit()) if folder.exists() else []


@router.post("/uploads", status_code=201)
def start_upload(data: UploadIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    limit = settings.max_video_bytes if data.kind == "video" else settings.max_image_bytes
    if data.size > limit:
        raise HTTPException(413, f"El archivo supera {limit // (1024 * 1024)} MB")
    pending = db.scalar(select(func.count(Media.id)).where(Media.owner_id == user.id, Media.status == "subiendo"))
    if pending >= MAX_PENDING:
        raise HTTPException(429, "Termina tus subidas pendientes antes de iniciar otra")
    media = Media(id=uuid.uuid4().hex, owner_id=user.id, kind=data.kind, declared_size=data.size)
    db.add(media)
    db.commit()
    return {"id": media.id, "chunk_size": settings.max_chunk_bytes}


@router.get("/uploads/{upload_id}")
def upload_state(upload_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned_upload(db, upload_id, user)
    return {"id": upload_id, "received": received(upload_id)}  # para reanudar


@router.put("/uploads/{upload_id}/chunks/{n}")
async def put_chunk(upload_id: str, n: int, request: Request, user: User = Depends(current_user),
                    db: Session = Depends(get_db)):
    media = owned_upload(db, upload_id, user)
    if not 0 <= n < MAX_CHUNKS:
        raise HTTPException(422, "Número de parte inválido")
    folder = chunks_dir(media.id)
    folder.mkdir(parents=True, exist_ok=True)
    others = sum(p.stat().st_size for p in folder.iterdir() if p.name.isdigit() and int(p.name) != n)
    room = min(settings.max_chunk_bytes, media.declared_size - others)
    buffer = bytearray()
    async for piece in request.stream():
        buffer.extend(piece)
        if len(buffer) > room:
            raise HTTPException(413, "La parte excede el tamaño permitido")
    tmp = folder / f"{n}.tmp"
    tmp.write_bytes(bytes(buffer))
    tmp.replace(folder / str(n))  # escritura atómica: reintentar es seguro
    return {"received": n, "bytes": len(buffer)}


@router.post("/uploads/{upload_id}/complete", response_model=MediaStatusOut, status_code=202)
def complete(upload_id: str, tasks: BackgroundTasks, user: User = Depends(current_user),
             db: Session = Depends(get_db)):
    media = owned_upload(db, upload_id, user)
    folder = chunks_dir(media.id)
    parts = received(media.id)
    if not parts or parts != list(range(len(parts))):
        raise HTTPException(409, "Faltan partes de la subida")
    if sum((folder / str(i)).stat().st_size for i in parts) != media.declared_size:
        raise HTTPException(409, "El tamaño no coincide con lo declarado")
    # Cierre atómico: dos "complete" simultáneos no ensamblan dos veces.
    claimed = db.execute(update(Media).where(Media.id == media.id, Media.status == "subiendo")
                         .values(status="procesando"))
    db.commit()
    if claimed.rowcount != 1:
        raise HTTPException(409, "La subida ya se cerró")
    db.refresh(media)
    original = settings.media_dir / "originals" / media.id
    original.parent.mkdir(parents=True, exist_ok=True)
    with original.open("wb") as out:
        for i in parts:
            with (folder / str(i)).open("rb") as part:
                shutil.copyfileobj(part, out)
    shutil.rmtree(folder, ignore_errors=True)
    with original.open("rb") as fh:
        if images.sniff(fh.read(16)) != media.kind:
            original.unlink()
            media.status, media.error_code = "error", "tipo_no_permitido"
            db.commit()
            raise HTTPException(415, "Tipo de archivo no permitido")
    media.path = f"originals/{media.id}"
    db.commit()
    tasks.add_task(process_media, media.id)
    return media_out(media)


def media_out(m: Media) -> MediaStatusOut:
    return MediaStatusOut(**{k: getattr(m, k) for k in MediaStatusOut.model_fields})


def is_staff(user: User | None) -> bool:
    return bool(user and ROLE_RANK.get(user.role, 0) >= ROLE_RANK["moderator"])


@router.get("/media/{media_id}/status", response_model=MediaStatusOut)
def media_status(media_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    media = db.get(Media, media_id)
    if not media or (media.owner_id != user.id and not is_staff(user)):
        raise HTTPException(404, "Archivo no encontrado")
    return media_out(media)


def is_public(db: Session, media_id: str) -> bool:
    checks = (
        select(ListingMedia.id).join(Listing, Listing.id == ListingMedia.listing_id)
        .where(ListingMedia.media_id == media_id, ListingMedia.moderation != "rechazado", visible_filter()),
        select(Post.id).where(Post.media_id == media_id, Post.status == "visible"),
        # Foto de perfil = selfie (nunca la INE, que ni siquiera está en esta tabla).
        select(SellerVerification.user_id).where(SellerVerification.selfie_media_id == media_id),
    )
    return any(db.execute(stmt.limit(1)).first() for stmt in checks)


def serve(db: Session, media_id: str, user: User | None, attr: str, mime: str | None) -> FileResponse:
    media = db.get(Media, media_id)
    allowed = media and media.status == "listo" and (
        is_staff(user) or (user and user.id == media.owner_id) or is_public(db, media_id)
    )
    if not allowed or not getattr(media, attr):
        raise HTTPException(404, "Archivo no encontrado")
    path = settings.media_dir / getattr(media, attr)
    if not path.is_file():
        raise HTTPException(404, "Archivo no encontrado")
    return FileResponse(path, media_type=mime or ("video/mp4" if media.kind == "video" else "image/webp"))


@router.get("/media/{media_id}/file")
def media_file(media_id: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    return serve(db, media_id, user, "path", None)


@router.get("/media/{media_id}/poster")
def media_poster(media_id: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    return serve(db, media_id, user, "poster_key", "image/jpeg")
