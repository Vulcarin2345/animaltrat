from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Integer, and_, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import Listing, ListingMedia, Media, SellerVerification, User
from ..schemas import AttachMediaIn, ListingIn, ListingMediaOut, ListingOut, ListingPage, SellerOut
from ..security import current_user, limited_user, optional_user, ROLE_RANK
from ..services.geo import CENTROIDS, haversine_km, normalize, round_coord
from ..services.video import MAX_SECONDS, MIN_SECONDS
from .catalog import like

router = APIRouter(prefix="/api/listings", tags=["marketplace"])
RADIUS_MIN, RADIUS_MAX, RADIUS_DEFAULT = 5, 100, 30
LOAD = (selectinload(Listing.media).selectinload(ListingMedia.media),
        selectinload(Listing.seller).selectinload(User.verification))


def visible_filter():
    """Publicados; el ganado además exige que el vendedor siga verificado."""
    verified = select(SellerVerification.user_id).where(SellerVerification.status == "verificado")
    suspended = select(SellerVerification.user_id).where(SellerVerification.status == "suspendido")
    return and_(
        Listing.status == "publicado",
        Listing.seller_id.not_in(suspended),
        or_(Listing.is_livestock.is_(False), Listing.seller_id.in_(verified)),
    )


def listing_out(item: Listing, distance: float | None = None) -> ListingOut:
    v = item.seller.verification
    media = []
    for lm in item.media:
        ready = lm.media.status == "listo"
        media.append(ListingMediaOut(
            slot=lm.slot, kind=lm.kind, media_id=lm.media_id, processing_status=lm.media.status,
            duration_s=lm.media.duration_s,
            url=f"/api/media/{lm.media_id}/file" if ready else None,
            poster_url=f"/api/media/{lm.media_id}/poster" if ready and lm.media.poster_key else None,
        ))
    return ListingOut(
        code=item.code, kind=item.kind, is_livestock=item.is_livestock, title=item.title,
        description=item.description, category=item.category, species=item.species, condition=item.condition,
        delivery=item.delivery, price_mxn=item.price_cents / 100, municipio=item.municipio, status=item.status,
        distance_km=None if distance is None else round(distance), created_at=item.created_at, media=media,
        seller=SellerOut(
            display_name=item.seller.display_name or "Vendedor", avatar_media_id=item.seller.avatar_media_id,
            verified=bool(v and v.status == "verificado"), since=item.seller.created_at.year,
        ),
    )


def load_listing(db: Session, code: str) -> Listing | None:
    return db.scalar(select(Listing).options(*LOAD).where(Listing.code == code.upper())
                     .execution_options(populate_existing=True))


def owned_listing(db: Session, code: str, user: User) -> Listing:
    item = load_listing(db, code)
    if not item or item.seller_id != user.id:
        raise HTTPException(404, "Anuncio no encontrado")
    return item


def next_code(db: Session) -> str:
    last = db.scalar(select(func.max(cast(func.substr(Listing.code, 7), Integer)))) or 0
    return f"AT-MK-{last + 1:02d}"


@router.get("", response_model=ListingPage)
def search(
    q: str = Query("", max_length=80),
    kind: Literal["ganado", "equipo"] | None = None,
    category: str = Query("", max_length=60),
    species: str = Query("", max_length=60),
    municipio: str = Query("", max_length=80),
    condition: Literal["nuevo", "usado"] | None = None,
    delivery: bool | None = None,
    min_price: float | None = Query(None, ge=0, allow_inf_nan=False),
    max_price: float | None = Query(None, ge=0, allow_inf_nan=False),
    lat: float | None = Query(None, ge=-90, le=90),
    lng: float | None = Query(None, ge=-180, le=180),
    # Fuera de 5-100 km se responde 422 (no se recorta).
    radius_km: float | None = Query(None, ge=RADIUS_MIN, le=RADIUS_MAX),
    sort: Literal["recent", "price_asc", "price_desc", "distance"] = "recent",
    page: int = Query(1, ge=1, le=10_000),
    page_size: int = Query(24, ge=1, le=60),
    db: Session = Depends(get_db),
):
    if (lat is None) != (lng is None) or (lat is None and (radius_km is not None or sort == "distance")):
        raise HTTPException(422, "Para buscar por zona envía lat y lng")
    stmt = select(Listing).options(*LOAD).where(visible_filter())
    for term in normalize(q).split():
        stmt = stmt.where(Listing.search_text.like(like(term), escape="\\"))
    for column, value in ((Listing.kind, kind), (Listing.condition, condition), (Listing.delivery, delivery)):
        if value is not None:
            stmt = stmt.where(column == value)
    if min_price is not None:
        stmt = stmt.where(Listing.price_cents >= round(min_price * 100))
    if max_price is not None:
        stmt = stmt.where(Listing.price_cents <= round(max_price * 100))
    # Comparaciones sin acentos y distancia en Python: suficiente al tamaño de un piloto estatal.
    rows = [(item, None) for item in db.scalars(stmt.order_by(Listing.created_at.desc(), Listing.id.desc()))]
    for field, value in (("category", category), ("species", species), ("municipio", municipio)):
        if value:
            rows = [r for r in rows if normalize(getattr(r[0], field)) == normalize(value)]
    if lat is not None:
        radius = radius_km or RADIUS_DEFAULT
        center = (round_coord(lat), round_coord(lng))
        rows = [
            (item, d) for item, _ in rows
            if item.approx_lat is not None
            and (d := haversine_km(*center, item.approx_lat, item.approx_lng)) <= radius
        ]
    if sort == "price_asc":
        rows.sort(key=lambda r: r[0].price_cents)
    elif sort == "price_desc":
        rows.sort(key=lambda r: -r[0].price_cents)
    elif sort == "distance":
        rows.sort(key=lambda r: r[1])
    start = (page - 1) * page_size
    return ListingPage(total=len(rows), page=page, page_size=page_size,
                       items=[listing_out(i, d) for i, d in rows[start:start + page_size]])


@router.get("/mine", response_model=list[ListingOut])
def mine(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Listing).options(*LOAD).where(Listing.seller_id == user.id).order_by(Listing.id.desc()))
    return [listing_out(i) for i in rows]


@router.get("/{code}", response_model=ListingOut)
def detail(code: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    item = load_listing(db, code)
    if item:
        privileged = user and (user.id == item.seller_id or ROLE_RANK[user.role] >= ROLE_RANK["moderator"])
        if privileged or db.scalar(select(Listing.id).where(Listing.id == item.id, visible_filter())):
            return listing_out(item)
    raise HTTPException(404, "Anuncio no encontrado")


@router.post("", response_model=ListingOut, status_code=201)
def create(data: ListingIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    coords = (data.lat, data.lng) if data.lat is not None else CENTROIDS.get(data.municipio)
    for _ in range(5):
        item = Listing(
            code=next_code(db), seller_id=user.id, kind=data.kind,
            is_livestock=data.kind == "ganado",  # lo decide el servidor
            title=data.title, description=data.description,
            search_text=normalize(f"{data.title} {data.description} {data.species}"),
            category=data.category, species=data.species, condition=data.condition, delivery=data.delivery,
            price_cents=round(data.price_mxn * 100), municipio=data.municipio,
            approx_lat=round_coord(coords[0]) if coords else None,
            approx_lng=round_coord(coords[1]) if coords else None,
        )
        db.add(item)
        try:
            db.commit()
            return listing_out(load_listing(db, item.code))
        except IntegrityError:
            db.rollback()
    raise HTTPException(503, "Intenta de nuevo")


@router.post("/{code}/media", response_model=ListingOut, status_code=201)
def attach_media(code: str, data: AttachMediaIn, user: User = Depends(limited_user), db: Session = Depends(get_db)):
    item = owned_listing(db, code, user)
    media = db.get(Media, data.media_id)
    if not media or media.owner_id != user.id or media.status in ("subiendo", "error"):
        raise HTTPException(422, "El archivo no existe o no terminó de subirse")
    if media.kind == "video" and data.slot != 5:
        raise HTTPException(422, "El video va en la vista 5")
    if item.is_livestock and data.slot == 5 and media.kind != "video":
        raise HTTPException(422, "En ganado la vista 5 es un video")
    for old in [m for m in item.media if m.slot == data.slot]:
        item.media.remove(old)
    db.flush()
    item.media.append(ListingMedia(media_id=media.id, slot=data.slot,
                                   kind="video" if media.kind == "video" else "photo"))
    if item.status in ("publicado", "pausado"):
        item.status = "borrador"  # cambiar archivos obliga a publicar (y validar) otra vez
    # en_revision y rechazado se conservan: cambiar archivos no salta la moderación.
    db.commit()
    return listing_out(load_listing(db, item.code))


def publish_blockers(item: Listing) -> list[str]:
    errors = []
    v = item.seller.verification
    if v and v.status == "suspendido":
        errors.append("vendedor_suspendido")
    if any(m.media.status != "listo" for m in item.media):
        errors.append("archivos_en_proceso_o_con_error")
    if any(m.moderation == "rechazado" for m in item.media) and item.status != "rechazado":
        errors.append("archivo_rechazado")
    if item.is_livestock:
        if not v or v.status != "verificado":
            errors.append("vendedor_no_verificado")
        video = next((m for m in item.media if m.slot == 5), None)
        if not video or video.kind != "video" or video.media.kind != "video":
            errors.append("falta_video_vista_5")
        elif video.media.status != "listo":
            errors.append("video_no_listo")
        elif video.media.duration_s is None or not MIN_SECONDS <= video.media.duration_s <= MAX_SECONDS:
            errors.append("video_duracion_invalida")
    return errors


@router.patch("/{code}/publish", response_model=ListingOut)
def publish(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    item = owned_listing(db, code, user)
    errors = publish_blockers(item)
    if errors:
        raise HTTPException(409, {"message": "El anuncio aún no se puede publicar", "errors": errors})
    # Un anuncio rechazado por moderación vuelve a revisión, no se publica solo.
    item.status = "en_revision" if item.status in ("rechazado", "en_revision") else "publicado"
    db.commit()
    return listing_out(item)


@router.patch("/{code}/pause", response_model=ListingOut)
def pause(code: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    item = owned_listing(db, code, user)
    if item.status != "publicado":
        raise HTTPException(409, "Solo se pausan anuncios publicados")
    item.status = "pausado"
    db.commit()
    return listing_out(item)
