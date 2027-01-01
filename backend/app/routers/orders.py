import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db, utcnow
from ..models import Order, OrderItem, Product
from ..schemas import OrderIn, OrderLineOut, OrderOut
from ..security import client_ip, order_limit
from .catalog import money

router = APIRouter(prefix="/api/orders", tags=["pedidos"])
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def new_folio() -> str:
    return f"AT-P-{utcnow():%y%m%d}-" + "".join(secrets.choice(ALPHABET) for _ in range(4))


@router.post("", response_model=OrderOut, status_code=201)
def create_order(data: OrderIn, request: Request, db: Session = Depends(get_db)):
    order_limit.check(client_ip(request))
    quantities: dict[str, int] = {}
    for item in data.items:
        code = item.code.upper()
        quantities[code] = quantities.get(code, 0) + item.qty
    if any(q > 999 for q in quantities.values()):
        raise HTTPException(422, "Cantidad máxima por producto: 999")
    products = {p.code: p for p in db.scalars(select(Product).where(Product.code.in_(quantities), Product.active))}
    missing = sorted(set(quantities) - set(products))
    if missing:
        raise HTTPException(422, f"Productos no disponibles: {', '.join(missing)}")

    def build() -> Order:
        # El precio siempre sale de la base de datos.
        items = [
            OrderItem(product_id=products[c].id, code=c, name=products[c].name, qty=q,
                      unit_price_cents=products[c].price_cents)
            for c, q in quantities.items()
        ]
        return Order(
            folio=new_folio(), customer_name=data.customer_name, whatsapp=data.whatsapp,
            municipio=data.municipio, notes=data.notes, items=items,
            total_cents=sum((i.unit_price_cents or 0) * i.qty for i in items),
            needs_quote=any(i.unit_price_cents is None for i in items),
        )

    for _ in range(5):
        order = build()
        db.add(order)
        try:
            db.commit()
            break
        except IntegrityError:  # folio repetido
            db.rollback()
    else:
        raise HTTPException(503, "No se pudo generar el folio, intenta de nuevo")
    return OrderOut(
        folio=order.folio, status=order.status, total_mxn=money(order.total_cents), needs_quote=order.needs_quote,
        items=[OrderLineOut(code=i.code, name=i.name, qty=i.qty, unit_price_mxn=money(i.unit_price_cents))
               for i in order.items],
    )
