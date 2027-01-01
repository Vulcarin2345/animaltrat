from datetime import datetime

from sqlalchemy import JSON, CheckConstraint, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, utcnow


def pk() -> Mapped[int]:
    return mapped_column(primary_key=True)


def created() -> Mapped[datetime]:
    return mapped_column(default=utcnow)


def fk(target: str, *, nullable: bool = False, ondelete: str = "CASCADE", **kw):
    return mapped_column(ForeignKey(target, ondelete=ondelete), nullable=nullable, index=True, **kw)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("role in ('user','moderator','admin')"),)
    id: Mapped[int] = pk()
    role: Mapped[str] = mapped_column(String(16), default="user")
    phone_hash: Mapped[str] = mapped_column(String(64), unique=True)
    display_name: Mapped[str] = mapped_column(String(60), default="")
    municipio: Mapped[str] = mapped_column(String(80), default="")
    avatar_media_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    token_version: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = created()
    verification: Mapped["SellerVerification | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )


class OtpCode(Base):
    __tablename__ = "otp_codes"
    phone_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime]
    attempts: Mapped[int] = mapped_column(default=0)


class SellerVerification(Base):
    __tablename__ = "seller_verification"
    __table_args__ = (
        CheckConstraint("status in ('sin_verificar','en_revision','verificado','rechazado','suspendido')"),
    )
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), default="sin_verificar")
    reason_code: Mapped[str | None] = mapped_column(String(40))
    selfie_media_id: Mapped[str | None] = mapped_column(String(32))
    ine_front_enc_path: Mapped[str | None] = mapped_column(String(300))
    ine_back_enc_path: Mapped[str | None] = mapped_column(String(300))
    ine_purge_at: Mapped[datetime | None]
    consent_version: Mapped[str | None] = mapped_column(String(20))
    consent_at: Mapped[datetime | None]
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)
    user: Mapped[User] = relationship(back_populates="verification")


class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(String(12), unique=True)
    slug: Mapped[str] = mapped_column(String(120), index=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(60), index=True)
    category_norm: Mapped[str] = mapped_column(String(60), index=True)
    species: Mapped[list] = mapped_column(JSON, default=list)
    species_norm: Mapped[str] = mapped_column(Text, default="|")
    search_text: Mapped[str] = mapped_column(Text, default="")
    price_cents: Mapped[int | None]
    unit: Mapped[str] = mapped_column(String(40), default="pieza")
    lead_days: Mapped[list] = mapped_column(JSON, default=list)
    badge: Mapped[str] = mapped_column(String(40), default="")
    short: Mapped[str] = mapped_column(Text, default="")
    description: Mapped[str] = mapped_column(Text, default="")
    features: Mapped[list] = mapped_column(JSON, default=list)
    specs: Mapped[dict] = mapped_column(JSON, default=dict)
    usage: Mapped[str] = mapped_column(Text, default="")
    tips: Mapped[list] = mapped_column(JSON, default=list)
    images: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(default=True)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = pk()
    folio: Mapped[str] = mapped_column(String(20), unique=True)
    status: Mapped[str] = mapped_column(String(20), default="recibido")
    customer_name: Mapped[str] = mapped_column(String(80))
    whatsapp: Mapped[str] = mapped_column(String(10))
    municipio: Mapped[str] = mapped_column(String(80))
    notes: Mapped[str] = mapped_column(String(500), default="")
    total_cents: Mapped[int] = mapped_column(default=0)
    needs_quote: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = created()
    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = pk()
    order_id: Mapped[int] = fk("orders.id")
    product_id: Mapped[int] = fk("products.id", ondelete="RESTRICT")
    code: Mapped[str] = mapped_column(String(12))
    name: Mapped[str] = mapped_column(String(160))
    qty: Mapped[int]
    unit_price_cents: Mapped[int | None]


class Media(Base):
    __tablename__ = "media"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    owner_id: Mapped[int] = fk("users.id")
    kind: Mapped[str] = mapped_column(String(8))  # video | image
    status: Mapped[str] = mapped_column(String(12), default="subiendo")  # subiendo|procesando|listo|error
    error_code: Mapped[str | None] = mapped_column(String(40))
    declared_size: Mapped[int] = mapped_column(default=0)
    path: Mapped[str | None] = mapped_column(String(300))  # relativo a MEDIA_DIR
    poster_key: Mapped[str | None] = mapped_column(String(300))
    duration_s: Mapped[float | None]
    width: Mapped[int | None]
    height: Mapped[int | None]
    bytes: Mapped[int | None]
    created_at: Mapped[datetime] = created()


class Listing(Base):
    __tablename__ = "listings"
    __table_args__ = (
        CheckConstraint("kind in ('ganado','equipo')"),
        CheckConstraint("status in ('borrador','en_revision','publicado','pausado','rechazado')"),
    )
    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(String(16), unique=True)
    seller_id: Mapped[int] = fk("users.id")
    kind: Mapped[str] = mapped_column(String(8))
    is_livestock: Mapped[bool]
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    search_text: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(60), default="")
    species: Mapped[str] = mapped_column(String(60), default="")
    condition: Mapped[str] = mapped_column(String(20), default="")
    delivery: Mapped[bool] = mapped_column(default=False)
    price_cents: Mapped[int]
    municipio: Mapped[str] = mapped_column(String(80))
    approx_lat: Mapped[float | None]  # siempre redondeado (~1 km)
    approx_lng: Mapped[float | None]
    status: Mapped[str] = mapped_column(String(12), default="borrador", index=True)
    created_at: Mapped[datetime] = created()
    seller: Mapped[User] = relationship()
    media: Mapped[list["ListingMedia"]] = relationship(cascade="all, delete-orphan", order_by="ListingMedia.slot")


class ListingMedia(Base):
    """Estado de proceso, duración, tamaño y póster viven en `media` (una sola fuente de verdad)."""

    __tablename__ = "listing_media"
    __table_args__ = (UniqueConstraint("listing_id", "slot"), CheckConstraint("slot between 1 and 5"))
    id: Mapped[int] = pk()
    listing_id: Mapped[int] = fk("listings.id")
    media_id: Mapped[str] = fk("media.id", ondelete="RESTRICT")
    kind: Mapped[str] = mapped_column(String(8))  # photo | video
    slot: Mapped[int]
    moderation: Mapped[str] = mapped_column(String(12), default="pendiente")  # pendiente|aprobado|rechazado
    media: Mapped[Media] = relationship()


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = pk()
    reporter_id: Mapped[int] = fk("users.id")
    target_type: Mapped[str] = mapped_column(String(16))
    target_id: Mapped[int]
    reason: Mapped[str] = mapped_column(String(40))
    detail: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(12), default="abierto", index=True)
    resolved_by: Mapped[int | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    created_at: Mapped[datetime] = created()


class Post(Base):
    __tablename__ = "posts"
    id: Mapped[int] = pk()
    author_id: Mapped[int] = fk("users.id")
    body: Mapped[str] = mapped_column(Text)
    media_id: Mapped[str | None] = fk("media.id", nullable=True, ondelete="SET NULL")
    status: Mapped[str] = mapped_column(String(10), default="visible", index=True)
    created_at: Mapped[datetime] = created()
    author: Mapped[User] = relationship()


class Comment(Base):
    __tablename__ = "comments"
    id: Mapped[int] = pk()
    post_id: Mapped[int] = fk("posts.id")
    author_id: Mapped[int] = fk("users.id")
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default="visible")
    created_at: Mapped[datetime] = created()
    author: Mapped[User] = relationship()


class Reaction(Base):
    __tablename__ = "reactions"
    __table_args__ = (UniqueConstraint("user_id", "post_id"),)
    id: Mapped[int] = pk()
    user_id: Mapped[int] = fk("users.id")
    post_id: Mapped[int] = fk("posts.id")
    kind: Mapped[str] = mapped_column(String(16), default="like")


class ForumThread(Base):
    __tablename__ = "forum_threads"
    id: Mapped[int] = pk()
    author_id: Mapped[int] = fk("users.id")
    title: Mapped[str] = mapped_column(String(140))
    body: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(60), default="general", index=True)
    status: Mapped[str] = mapped_column(String(10), default="visible")
    created_at: Mapped[datetime] = created()
    author: Mapped[User] = relationship()


class ForumReply(Base):
    __tablename__ = "forum_replies"
    id: Mapped[int] = pk()
    thread_id: Mapped[int] = fk("forum_threads.id")
    author_id: Mapped[int] = fk("users.id")
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default="visible")
    created_at: Mapped[datetime] = created()
    author: Mapped[User] = relationship()


class AccessLog(Base):
    __tablename__ = "access_log"
    id: Mapped[int] = pk()
    actor_id: Mapped[int | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    subject_user_id: Mapped[int | None]
    action: Mapped[str] = mapped_column(String(40))
    ip: Mapped[str] = mapped_column(String(45), default="")
    created_at: Mapped[datetime] = created()
