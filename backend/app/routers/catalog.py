from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Product
from ..schemas import ProductOut, ProductPage
from ..services.geo import normalize

router = APIRouter(prefix="/api/products", tags=["catálogo"])


def like(term: str) -> str:
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def money(cents: int | None) -> float | None:
    return None if cents is None else cents / 100


def product_out(p: Product) -> ProductOut:
    fields = {k: getattr(p, k) for k in ProductOut.model_fields if k != "price_mxn"}
    return ProductOut(price_mxn=money(p.price_cents), **fields)


@router.get("", response_model=ProductPage)
def list_products(
    q: str = Query("", max_length=80),
    category: str = Query("", max_length=60),
    species: str = Query("", max_length=60),
    sort: Literal["code", "name", "price_asc", "price_desc"] = "code",
    page: int = Query(1, ge=1, le=10_000),
    page_size: int = Query(24, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(Product).where(Product.active)
    for term in normalize(q).split():
        stmt = stmt.where(Product.search_text.like(like(term), escape="\\"))
    if category:
        stmt = stmt.where(Product.category_norm == normalize(category))
    if species:
        stmt = stmt.where(Product.species_norm.like(like(f"|{normalize(species)}|"), escape="\\"))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    order = {
        "code": [Product.code],
        "name": [Product.search_text],
        "price_asc": [Product.price_cents.is_(None), Product.price_cents, Product.code],
        "price_desc": [Product.price_cents.is_(None), Product.price_cents.desc(), Product.code],
    }[sort]
    rows = db.scalars(stmt.order_by(*order).offset((page - 1) * page_size).limit(page_size))
    return ProductPage(total=total, page=page, page_size=page_size, items=[product_out(p) for p in rows])


@router.get("/{code}", response_model=ProductOut)
def get_product(code: str, db: Session = Depends(get_db)):
    product = db.scalar(select(Product).where(Product.code == code.upper(), Product.active))
    if not product:
        raise HTTPException(404, "Producto no encontrado")
    return product_out(product)
