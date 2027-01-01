import hmac
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db, utcnow
from ..models import OtpCode, SellerVerification, User
from ..schemas import MeOut, OtpVerifyIn, PhoneIn, ProfileIn
from ..security import (COOKIE, client_ip, current_user, get_otp_provider, keyed_hash, new_otp,
                        otp_ip_limit, otp_phone_limit, set_session_cookie, verify_ip_limit)

router = APIRouter(prefix="/api", tags=["cuenta"])


def me_out(user: User) -> MeOut:
    return MeOut(
        id=user.id, role=user.role, display_name=user.display_name, municipio=user.municipio,
        avatar_media_id=user.avatar_media_id,
        verification_status=user.verification.status if user.verification else "sin_verificar",
    )


@router.post("/auth/otp/request", status_code=202)
def request_otp(data: PhoneIn, request: Request, db: Session = Depends(get_db)):
    phone_hash = keyed_hash(data.phone)
    otp_ip_limit.check(client_ip(request))
    otp_phone_limit.check(phone_hash)
    code = new_otp()
    row = db.get(OtpCode, phone_hash) or OtpCode(phone_hash=phone_hash)
    row.code_hash, row.expires_at, row.attempts = keyed_hash(f"{phone_hash}:{code}"), utcnow() + timedelta(minutes=5), 0
    db.add(row)
    db.commit()
    get_otp_provider().send(data.phone, code)
    return {"detail": "Te enviamos un código"}


@router.post("/auth/otp/verify", response_model=MeOut)
def verify_otp(data: OtpVerifyIn, request: Request, response: Response, db: Session = Depends(get_db)):
    verify_ip_limit.check(client_ip(request))
    phone_hash = keyed_hash(data.phone)
    row = db.get(OtpCode, phone_hash)
    if not row or row.expires_at < utcnow() or row.attempts >= 5:
        raise HTTPException(401, "Código inválido o vencido")
    if not hmac.compare_digest(row.code_hash, keyed_hash(f"{phone_hash}:{data.code}")):
        row.attempts += 1
        db.commit()
        raise HTTPException(401, "Código inválido o vencido")
    db.delete(row)
    user = db.scalar(select(User).where(User.phone_hash == phone_hash))
    if not user:
        user = User(phone_hash=phone_hash, verification=SellerVerification())
        db.add(user)
    db.commit()
    set_session_cookie(response, user)
    return me_out(user)


@router.post("/auth/logout", status_code=204)
def logout(response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.token_version += 1  # invalida también los tokens copiados
    db.commit()
    response.delete_cookie(COOKIE, path="/")


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(current_user)):
    return me_out(user)


@router.patch("/me", response_model=MeOut)
def update_me(data: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.display_name, user.municipio = data.display_name, data.municipio
    db.commit()
    return me_out(user)
