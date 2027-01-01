"""Verificación de vendedor. La selfie es la foto pública; la INE se guarda cifrada y se purga."""
import uuid
from datetime import timedelta
from pathlib import Path

from cryptography.fernet import Fernet
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db, utcnow
from ..models import Media, SellerVerification, User
from ..security import limited_user, current_user
from ..services import images
from ..services.video import MediaError

router = APIRouter(prefix="/api/me/verification", tags=["verificación"])
CONSENT_VERSION = "2027-01"  # versión vigente del aviso de privacidad
PURGE_DAYS = 30


def get_fernet() -> Fernet:
    if not settings.ine_key:
        raise HTTPException(503, "La carga de INE no está habilitada (falta INE_ENCRYPTION_KEY)")
    try:
        return Fernet(settings.ine_key.encode())
    except ValueError:
        raise HTTPException(503, "INE_ENCRYPTION_KEY no es una llave Fernet válida") from None


def record_for(db: Session, user: User) -> SellerVerification:
    record = user.verification
    if record is None:
        record = user.verification = SellerVerification(status="sin_verificar")
        db.add(record)
    if record.status == "suspendido":
        raise HTTPException(403, "Tu perfil de venta está suspendido")
    return record


def delete_ine(record: SellerVerification) -> None:
    for attr in ("ine_front_enc_path", "ine_back_enc_path"):
        path = getattr(record, attr)
        if path:
            (settings.media_dir / path).unlink(missing_ok=True)
            setattr(record, attr, None)
    record.ine_purge_at = None


def purge_expired_ine(db: Session) -> int:
    due = db.scalars(select(SellerVerification).where(SellerVerification.ine_purge_at <= utcnow())).all()
    for record in due:
        delete_ine(record)
        if record.status == "en_revision":  # sin INE ya no se puede aprobar
            record.status = "sin_verificar"
    db.commit()
    return len(due)


def refresh_status(record: SellerVerification) -> None:
    complete = record.selfie_media_id and record.ine_front_enc_path and record.ine_back_enc_path
    record.status = "en_revision" if complete else "sin_verificar"
    record.reason_code = None


def read_image(file: UploadFile, max_side: int) -> tuple[bytes, int, int]:
    data = file.file.read(settings.max_image_bytes + 1)
    if len(data) > settings.max_image_bytes:
        raise HTTPException(413, "La imagen supera 15 MB")
    if images.sniff(data[:16]) != "image":
        raise HTTPException(415, "Sube una foto JPG, PNG o WebP")
    try:
        return images.to_webp(data, max_side)
    except MediaError as exc:
        raise HTTPException(422, exc.code) from None


def state(record: SellerVerification | None) -> dict:
    if record is None:
        return {"status": "sin_verificar", "reason_code": None, "has_selfie": False, "has_ine": False}
    return {"status": record.status, "reason_code": record.reason_code,
            "has_selfie": bool(record.selfie_media_id), "has_ine": bool(record.ine_front_enc_path),
            "consent_version": CONSENT_VERSION}


@router.get("")
def my_verification(user: User = Depends(current_user)):
    return state(user.verification)


@router.post("/selfie")
def upload_selfie(file: UploadFile = File(...), user: User = Depends(limited_user), db: Session = Depends(get_db)):
    record = record_for(db, user)
    data, width, height = read_image(file, 640)
    media_id = uuid.uuid4().hex
    rel = Path("processed") / f"{media_id}.webp"
    (settings.media_dir / rel).parent.mkdir(parents=True, exist_ok=True)
    (settings.media_dir / rel).write_bytes(data)
    db.add(Media(id=media_id, owner_id=user.id, kind="image", status="listo", path=str(rel),
                 width=width, height=height, bytes=len(data), declared_size=len(data)))
    record.selfie_media_id = user.avatar_media_id = media_id
    refresh_status(record)  # cambiar la foto obliga a revisar de nuevo
    db.commit()
    return state(record)


@router.post("/ine")
def upload_ine(
    front: UploadFile = File(...),
    back: UploadFile = File(...),
    consent_version: str = Form(...),
    consent: bool = Form(...),
    user: User = Depends(limited_user),
    db: Session = Depends(get_db),
):
    fernet = get_fernet()
    if not consent or consent_version != CONSENT_VERSION:
        raise HTTPException(422, f"Debes aceptar el aviso de privacidad vigente ({CONSENT_VERSION})")
    record = record_for(db, user)
    encrypted = [fernet.encrypt(read_image(f, 2000)[0]) for f in (front, back)]
    delete_ine(record)
    folder = settings.media_dir / "private"
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    paths = []
    for blob in encrypted:
        rel = f"private/{uuid.uuid4().hex}.enc"
        (settings.media_dir / rel).write_bytes(blob)
        (settings.media_dir / rel).chmod(0o600)
        paths.append(rel)
    record.ine_front_enc_path, record.ine_back_enc_path = paths
    record.consent_version, record.consent_at = consent_version, utcnow()
    # Si nunca hay decisión, tampoco se conserva indefinidamente.
    record.ine_purge_at = utcnow() + timedelta(days=PURGE_DAYS * 3)
    refresh_status(record)
    db.commit()
    return state(record)
