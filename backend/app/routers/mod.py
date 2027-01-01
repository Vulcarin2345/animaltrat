"""Moderación. Todo el router exige rol moderator (o admin)."""
from datetime import timedelta

from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db, utcnow
from ..models import (AccessLog, Comment, ForumReply, ForumThread, Listing, Post, Report,
                      SellerVerification, User)
from ..schemas import ListingOut, RejectIn, ResolveIn
from ..security import client_ip, require_role
from .marketplace import LOAD, listing_out, load_listing, publish_blockers
from .verification import PURGE_DAYS, get_fernet

moderator = require_role("moderator")
router = APIRouter(prefix="/api/mod", tags=["moderación"], dependencies=[Depends(moderator)])
TARGETS = {"listing": Listing, "post": Post, "comment": Comment, "thread": ForumThread, "reply": ForumReply}


def audit(db: Session, actor: User, subject: int | None, action: str, request: Request) -> None:
    db.add(AccessLog(actor_id=actor.id, subject_user_id=subject, action=action, ip=client_ip(request)))


def verification_of(db: Session, user_id: int) -> SellerVerification:
    record = db.get(SellerVerification, user_id)
    if not record:
        raise HTTPException(404, "Verificación no encontrada")
    return record


@router.get("/verifications")
def queue(status: str = "en_revision", db: Session = Depends(get_db)):
    rows = db.scalars(select(SellerVerification).where(SellerVerification.status == status)
                      .order_by(SellerVerification.updated_at).limit(100))
    return [{"user_id": r.user_id, "status": r.status, "display_name": r.user.display_name,
             "municipio": r.user.municipio, "selfie_media_id": r.selfie_media_id,
             "has_ine": bool(r.ine_front_enc_path), "updated_at": r.updated_at} for r in rows]


@router.get("/verifications/{user_id}/ine/{side}")
def read_ine(user_id: int, side: str, request: Request, actor: User = Depends(moderator),
             db: Session = Depends(get_db)):
    if side not in ("front", "back"):
        raise HTTPException(404, "Documento no encontrado")
    record = verification_of(db, user_id)
    rel = record.ine_front_enc_path if side == "front" else record.ine_back_enc_path
    if not rel:
        raise HTTPException(404, "Documento no encontrado")
    # Se registra antes de entregar: si falla el log, no hay lectura.
    audit(db, actor, user_id, f"leer_ine_{side}", request)
    db.commit()
    try:
        data = get_fernet().decrypt((settings.media_dir / rel).read_bytes())
    except (OSError, InvalidToken):
        raise HTTPException(500, "No se pudo leer el documento") from None
    return Response(data, media_type="image/webp", headers={"Cache-Control": "no-store"})


def decide(db: Session, record: SellerVerification, status: str, reason: str | None) -> None:
    record.status, record.reason_code = status, reason
    if record.ine_front_enc_path:
        record.ine_purge_at = utcnow() + timedelta(days=PURGE_DAYS)


@router.post("/verifications/{user_id}/approve")
def approve_seller(user_id: int, request: Request, actor: User = Depends(moderator), db: Session = Depends(get_db)):
    record = verification_of(db, user_id)
    if actor.id == user_id:
        raise HTTPException(403, "No puedes aprobar tu propia verificación")
    if record.status != "en_revision" or not (record.selfie_media_id and record.ine_front_enc_path):
        raise HTTPException(409, "La verificación no está lista para aprobarse")
    decide(db, record, "verificado", None)
    audit(db, actor, user_id, "aprobar_verificacion", request)
    db.commit()
    return {"user_id": user_id, "status": record.status}


@router.post("/verifications/{user_id}/reject")
def reject_seller(user_id: int, data: RejectIn, request: Request, actor: User = Depends(moderator),
                  db: Session = Depends(get_db)):
    record = verification_of(db, user_id)
    if record.status != "en_revision":
        raise HTTPException(409, "La verificación no está en revisión")
    decide(db, record, "rechazado", data.reason_code)
    audit(db, actor, user_id, "rechazar_verificacion", request)
    db.commit()
    return {"user_id": user_id, "status": record.status}


@router.post("/verifications/{user_id}/suspend")
def suspend_seller(user_id: int, data: RejectIn, request: Request, actor: User = Depends(moderator),
                   db: Session = Depends(get_db)):
    record = verification_of(db, user_id)
    decide(db, record, "suspendido", data.reason_code)
    for item in db.scalars(select(Listing).where(Listing.seller_id == user_id, Listing.status == "publicado")):
        item.status = "pausado"
    audit(db, actor, user_id, "suspender_vendedor", request)
    db.commit()
    return {"user_id": user_id, "status": record.status}


@router.get("/listings", response_model=list[ListingOut])
def listing_queue(status: str = "en_revision", db: Session = Depends(get_db)):
    rows = db.scalars(select(Listing).options(*LOAD).where(Listing.status == status).order_by(Listing.id).limit(100))
    return [listing_out(i) for i in rows]


@router.post("/listings/{code}/{decision}", response_model=ListingOut)
def moderate_listing(code: str, decision: str, request: Request, actor: User = Depends(moderator),
                     db: Session = Depends(get_db)):
    item = load_listing(db, code)
    if not item or decision not in ("approve", "reject"):
        raise HTTPException(404, "Anuncio no encontrado")
    for lm in item.media:
        lm.moderation = "aprobado" if decision == "approve" else "rechazado"
    if decision == "approve":
        errors = publish_blockers(item)  # moderar no se salta las reglas de publicación
        if errors:
            db.rollback()
            raise HTTPException(409, {"message": "No cumple las reglas de publicación", "errors": errors})
        item.status = "publicado"
    else:
        item.status = "rechazado"
    audit(db, actor, item.seller_id, f"anuncio_{decision}", request)
    db.commit()
    return listing_out(item)


@router.get("/reports")
def reports(status: str = "abierto", db: Session = Depends(get_db)):
    rows = db.scalars(select(Report).where(Report.status == status).order_by(Report.id).limit(100))
    return [{"id": r.id, "target_type": r.target_type, "target_id": r.target_id, "reason": r.reason,
             "detail": r.detail, "status": r.status, "created_at": r.created_at} for r in rows]


@router.post("/reports/{report_id}/resolve")
def resolve_report(report_id: int, data: ResolveIn, request: Request, actor: User = Depends(moderator),
                   db: Session = Depends(get_db)):
    report = db.get(Report, report_id)
    if not report or report.status != "abierto":
        raise HTTPException(404, "Reporte no encontrado")
    if data.action == "ocultar":
        target = db.get(TARGETS[report.target_type], report.target_id)
        if target:
            target.status = "rechazado" if report.target_type == "listing" else "oculto"
    report.status = "resuelto" if data.action == "ocultar" else "descartado"
    report.resolved_by = actor.id
    audit(db, actor, None, f"reporte_{data.action}", request)
    db.commit()
    return {"id": report.id, "status": report.status}


