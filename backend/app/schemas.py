"""Modelos de entrada/salida. Las respuestas públicas son listas blancas explícitas."""
import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from .services.geo import canonical_municipio


def Text(min_length: int = 0, max_length: int = 2000):
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)]


def clean_phone(value: str) -> str:
    digits = re.sub(r"[\s\-()]", "", value or "")
    if not re.fullmatch(r"[0-9]{10}", digits):
        raise ValueError("Escribe tu número a 10 dígitos")
    return digits


def valid_municipio(value: str) -> str:
    name = canonical_municipio(value)
    if not name:
        raise ValueError("Municipio de Puebla no reconocido")
    return name


class PhoneIn(BaseModel):
    phone: str
    _phone = field_validator("phone")(clean_phone)


class OtpVerifyIn(PhoneIn):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class ProfileIn(BaseModel):
    display_name: Text(2, 60)
    municipio: str
    _municipio = field_validator("municipio")(valid_municipio)


class MeOut(BaseModel):
    id: int
    role: str
    display_name: str
    municipio: str
    avatar_media_id: str | None
    verification_status: str


class ProductOut(BaseModel):
    code: str
    slug: str
    name: str
    category: str
    species: list[str]
    price_mxn: float | None
    unit: str
    lead_days: list[int]
    badge: str
    short: str
    description: str
    features: list[str]
    specs: dict
    usage: str
    tips: list[str]
    images: list


class Page(BaseModel):
    total: int
    page: int
    page_size: int


class ProductPage(Page):
    items: list[ProductOut]


class OrderItemIn(BaseModel):
    code: Text(3, 12)
    qty: int = Field(ge=1, le=999)


class OrderIn(BaseModel):
    # Los precios o totales que mande el cliente se ignoran.
    model_config = ConfigDict(extra="ignore")
    customer_name: Text(2, 80)
    whatsapp: str
    municipio: str
    notes: Text(0, 500) = ""
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)
    _phone = field_validator("whatsapp")(clean_phone)
    _municipio = field_validator("municipio")(valid_municipio)


class OrderLineOut(BaseModel):
    code: str
    name: str
    qty: int
    unit_price_mxn: float | None


class OrderOut(BaseModel):
    folio: str
    status: str
    total_mxn: float
    needs_quote: bool
    items: list[OrderLineOut]


class ListingIn(BaseModel):
    kind: Literal["ganado", "equipo"]
    title: Text(4, 120)
    description: Text(0, 3000) = ""
    category: Text(0, 60) = ""
    species: Text(0, 60) = ""
    condition: Literal["", "nuevo", "usado"] = ""
    delivery: bool = False
    price_mxn: float = Field(ge=0, le=10_000_000, allow_inf_nan=False)
    municipio: str
    lat: float | None = Field(None, ge=17.8, le=20.9)  # caja aproximada de Puebla
    lng: float | None = Field(None, ge=-99.1, le=-96.7)
    _municipio = field_validator("municipio")(valid_municipio)

    @model_validator(mode="after")
    def _pair(self):
        if (self.lat is None) != (self.lng is None):
            raise ValueError("Envía lat y lng juntas")
        return self


class AttachMediaIn(BaseModel):
    media_id: Text(32, 32)
    slot: int = Field(ge=1, le=5)


class ListingMediaOut(BaseModel):
    slot: int
    kind: str
    media_id: str
    processing_status: str
    duration_s: float | None
    url: str | None
    poster_url: str | None


class SellerOut(BaseModel):
    display_name: str
    avatar_media_id: str | None
    verified: bool
    since: int


class ListingOut(BaseModel):
    """Nunca incluye teléfono ni coordenadas."""

    code: str
    kind: str
    is_livestock: bool
    title: str
    description: str
    category: str
    species: str
    condition: str
    delivery: bool
    price_mxn: float
    municipio: str
    status: str
    distance_km: int | None = None
    seller: SellerOut
    media: list[ListingMediaOut]
    created_at: datetime


class ListingPage(Page):
    items: list[ListingOut]


class UploadIn(BaseModel):
    kind: Literal["video", "image"]
    size: int = Field(gt=0)


class MediaStatusOut(BaseModel):
    id: str
    kind: str
    status: str
    error_code: str | None
    duration_s: float | None
    width: int | None
    height: int | None
    bytes: int | None


class PostIn(BaseModel):
    body: Text(1, 2000)
    media_id: str | None = None


class CommentIn(BaseModel):
    body: Text(1, 1000)


class ReactionIn(BaseModel):
    kind: Literal["like", "util", "felicidades"] = "like"


class ThreadIn(BaseModel):
    title: Text(4, 140)
    body: Text(1, 5000)
    category: Text(1, 60) = "general"


class ReplyIn(BaseModel):
    body: Text(1, 5000)


class ReportIn(BaseModel):
    target_type: Literal["listing", "post", "comment", "thread", "reply"]
    target: Text(1, 20)  # código AT-MK-NN para anuncios; id numérico para lo demás
    reason: Literal["fraude", "spam", "maltrato_animal", "ofensivo", "dato_personal", "otro"]
    detail: Text(0, 500) = ""


class RejectIn(BaseModel):
    reason_code: Annotated[str, StringConstraints(pattern=r"^[a-z0-9_]{2,40}$")]


class ResolveIn(BaseModel):
    action: Literal["descartar", "ocultar"]
