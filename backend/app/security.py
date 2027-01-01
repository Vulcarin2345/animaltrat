import hashlib
import hmac
import logging
import secrets
import threading
import time
from datetime import timedelta
from typing import Protocol

import jwt
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User

log = logging.getLogger("animaltrat")
COOKIE = "at_session"
ROLE_RANK = {"user": 0, "moderator": 1, "admin": 2}


def keyed_hash(value: str) -> str:
    return hmac.new(settings.phone_pepper.encode(), value.encode(), hashlib.sha256).hexdigest()


def new_otp() -> str:
    return f"{secrets.randbelow(10**6):06d}"


class OTPProvider(Protocol):
    def send(self, phone: str, code: str) -> None: ...


class ConsoleOTPProvider:
    """Solo desarrollo: imprime el código en el log."""

    def send(self, phone: str, code: str) -> None:
        log.warning("[OTP DEV] teléfono ******%s código %s", phone[-4:], code)


OTP_PROVIDERS: dict[str, type] = {"console": ConsoleOTPProvider}  # agrega aquí SMS/WhatsApp


def get_otp_provider() -> OTPProvider:
    try:
        return OTP_PROVIDERS[settings.otp_provider]()
    except KeyError:
        raise HTTPException(503, "Proveedor de OTP no configurado") from None


def set_session_cookie(response: Response, user: User) -> None:
    now = int(time.time())
    ttl = int(timedelta(days=settings.session_days).total_seconds())
    token = jwt.encode(
        {"sub": str(user.id), "ver": user.token_version, "iat": now, "exp": now + ttl},
        settings.jwt_secret,
        algorithm="HS256",
    )
    response.set_cookie(
        COOKIE, token, max_age=ttl, httponly=True, samesite="lax", secure=not settings.is_dev, path="/"
    )


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], options={"require": ["exp", "sub"]})
        user = db.get(User, int(data["sub"]))
    except (jwt.PyJWTError, ValueError):
        return None
    if user is None or data.get("ver") != user.token_version:
        return None
    return user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Inicia sesión para continuar")
    return user


def require_role(role: str):
    def dependency(user: User = Depends(current_user)) -> User:
        # El rol se lee de la base en cada petición, nunca del token.
        if ROLE_RANK.get(user.role, -1) < ROLE_RANK[role]:
            raise HTTPException(403, "No tienes permiso")
        return user

    return dependency


class TokenBucket:
    """En memoria y por proceso. Con varios workers, mover a Redis."""

    def __init__(self, capacity: int, per_seconds: float):
        self.capacity, self.rate = capacity, capacity / per_seconds
        self._state: dict[str, tuple[float, float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        with self._lock:
            if len(self._state) > 10_000:  # evita crecimiento sin límite
                full_after = self.capacity / self.rate
                self._state = {k: v for k, v in self._state.items() if now - v[1] < full_after}
            tokens, last = self._state.get(key, (float(self.capacity), now))
            tokens = min(self.capacity, tokens + (now - last) * self.rate)
            ok = tokens >= 1
            self._state[key] = (tokens - 1 if ok else tokens, now)
            return ok

    def check(self, key: str) -> None:
        if not self.allow(key):
            raise HTTPException(429, "Demasiados intentos, espera un momento", headers={"Retry-After": "60"})

    def reset(self) -> None:
        with self._lock:
            self._state.clear()


otp_phone_limit = TokenBucket(3, 600)
otp_ip_limit = TokenBucket(10, 600)
verify_ip_limit = TokenBucket(20, 600)
order_limit = TokenBucket(5, 300)
write_limit = TokenBucket(30, 300)  # publicaciones, comentarios, reportes, subidas


def client_ip(request: Request) -> str:
    # Detrás de un proxy usa uvicorn --proxy-headers --forwarded-allow-ips.
    return request.client.host if request.client else "?"


def limited_user(user: User = Depends(current_user)) -> User:
    write_limit.check(str(user.id))
    return user


