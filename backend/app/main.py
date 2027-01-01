import logging
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import update

from .config import settings
from .db import SessionLocal, init_db
from .models import Media
from .routers import auth, catalog, foros, marketplace, media, mod, muro, orders, verification

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("animaltrat")
MAX_BODY = 32 * 1024 * 1024  # dos fotos de INE; los videos suben por partes de 8 MB


class BodyLimit:
    """Corta peticiones demasiado grandes aunque no declaren Content-Length."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        declared = dict(scope["headers"]).get(b"content-length", b"0")
        if declared.isdigit() and int(declared) > MAX_BODY:
            return await JSONResponse({"detail": "Petición demasiado grande"}, 413)(scope, receive, send)
        seen = 0

        async def limited():
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > MAX_BODY:
                return {"type": "http.disconnect"}
            return message

        await self.app(scope, limited, send)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    settings.media_dir.mkdir(parents=True, exist_ok=True)
    with SessionLocal() as db:
        # Supone un solo proceso: lo que quedó a medias por un reinicio se marca para volver a subir.
        db.execute(update(Media).where(Media.status == "procesando").values(status="error", error_code="interrumpido"))
        db.commit()
        verification.purge_expired_ine(db)
    yield


app = FastAPI(
    title="AnimalTrat+ API", version="0.2.0", lifespan=lifespan,
    docs_url="/docs" if settings.is_dev else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.is_dev else None,
)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Defensa CSRF adicional a SameSite: el Origin de una escritura debe ser propio o permitido.
    origin = request.headers.get("origin")
    if origin and request.method not in ("GET", "HEAD", "OPTIONS"):
        if origin not in settings.cors_origins and urlsplit(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": "Origen no permitido"}, 403)
    try:
        response = await call_next(request)
    except Exception:
        log.exception("Error no controlado en %s %s", request.method, request.url.path)
        response = JSONResponse({"detail": "Error interno"}, 500)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), geolocation=(self), microphone=(self)"
    if request.url.path not in ("/docs", "/openapi.json"):
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if not settings.is_dev:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


app.add_middleware(BodyLimit)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    # Sin devolver el valor recibido (teléfonos, códigos).
    errors = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse({"detail": errors}, 422)


for module in (catalog, orders, auth, marketplace, media, verification, muro, foros, mod):
    app.include_router(module.router)


@app.get("/api/health", tags=["sistema"])
def health():
    return {"ok": True}
