"""Carga datos desde frontend/assets/data. Uso:

    python -m app.seed                                  # catálogo (+ datos demo si ENV=dev)
    python -m app.seed --promote 2221234567 moderator   # asigna rol a un teléfono
"""
import argparse
import json
from datetime import timedelta
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import REPO_DIR, settings
from .db import SessionLocal, init_db, utcnow
from .models import Comment, ForumReply, ForumThread, Listing, Post, Product, SellerVerification, User
from .schemas import clean_phone
from .security import keyed_hash
from .services.geo import CENTROIDS, canonical_municipio, normalize, round_coord

DATA_DIR = REPO_DIR / "frontend" / "assets" / "data"


def load(name: str, data_dir: Path = DATA_DIR) -> list[dict]:
    path = data_dir / name
    if not path.is_file():
        print(f"  (no existe {path.name}, se omite)")
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as exc:
        print(f"  ({path.name} no es JSON válido, se omite: {exc})")
        return []
    if isinstance(data, dict):  # admite {"items": [...]} o similar
        data = next((v for v in data.values() if isinstance(v, list)), [])
    return [x for x in data if isinstance(x, dict)]


def cents(value) -> int | None:
    return round(value * 100) if isinstance(value, (int, float)) and value >= 0 else None


def seed_products(db: Session, items: list[dict]) -> int:
    count = 0
    for raw in items:
        code, name = str(raw.get("code") or "").upper(), str(raw.get("name") or "")
        if not code or not name:
            continue
        product = db.scalar(select(Product).where(Product.code == code)) or Product(code=code)
        species = [str(s) for s in raw.get("species") or []]
        category = str(raw.get("category") or "")
        # Solo se copian campos conocidos: costos o proveedores del JSON nunca entran.
        product.name, product.slug = name, str(raw.get("slug") or code.lower())
        product.category, product.category_norm = category, normalize(category)
        product.species = species
        product.species_norm = "|" + "|".join(normalize(s) for s in species) + "|"
        product.search_text = normalize(f"{name} {code}")
        product.price_cents = cents(raw.get("price_mxn"))
        product.unit = str(raw.get("unit") or "pieza")
        product.lead_days = [int(d) for d in raw.get("lead_days") or []]
        product.badge, product.short = str(raw.get("badge") or ""), str(raw.get("short") or "")
        product.description, product.usage = str(raw.get("description") or ""), str(raw.get("usage") or "")
        product.features, product.tips = list(raw.get("features") or []), list(raw.get("tips") or [])
        product.specs, product.images = dict(raw.get("specs") or {}), list(raw.get("images") or [])
        product.active = True
        db.add(product)
        db.flush()
        count += 1
    db.commit()
    return count


def demo_user(db: Session, name: str, municipio: str = "", verified: bool = False, since: int | None = None) -> User:
    # "demo:" no es un teléfono válido: nadie puede iniciar sesión como estos usuarios.
    key = keyed_hash(f"demo:{normalize(name)}")
    user = db.scalar(select(User).where(User.phone_hash == key))
    if not user:
        user = User(phone_hash=key, display_name=name[:60], municipio=canonical_municipio(municipio) or "",
                    verification=SellerVerification(status="verificado" if verified else "sin_verificar"))
        if since:
            user.created_at = utcnow().replace(year=int(since), month=1, day=1)
        db.add(user)
        db.flush()
    return user


def ago(raw: dict, key: str = "hours"):
    return utcnow() - timedelta(hours=float(raw.get(key) or 0))


def seed_market(db: Session, items: list[dict]) -> int:
    count = 0
    for raw in items:
        code, title = str(raw.get("code") or "").upper(), str(raw.get("title") or "")
        municipio = canonical_municipio(str(raw.get("municipio") or ""))
        price = cents(raw.get("price_mxn"))
        if not (code and title and municipio and price is not None):
            continue
        if db.scalar(select(Listing.id).where(Listing.code == code)):
            continue
        seller = raw.get("seller") or {}
        user = demo_user(db, str(seller.get("name") or "Vendedor demo"), str(seller.get("municipio") or municipio),
                         bool(seller.get("verified")), seller.get("memberSince"))
        livestock = raw.get("kind") != "equipo"
        coords = CENTROIDS.get(municipio)
        description = raw.get("description") or ""
        if isinstance(description, list):
            description = "\n\n".join(map(str, description))
        condition = normalize(str(raw.get("condition") or ""))
        db.add(Listing(
            code=code, seller_id=user.id, kind="ganado" if livestock else "equipo", is_livestock=livestock,
            title=title[:120], description=description,
            search_text=normalize(f"{title} {description} {raw.get('species') or ''}"),
            category=str(raw.get("category") or ""), species=str(raw.get("species") or ""),
            condition=condition if condition in ("nuevo", "usado") else "",
            delivery=bool(raw.get("delivery")), price_cents=price, municipio=municipio,
            approx_lat=round_coord(coords[0]) if coords else None,
            approx_lng=round_coord(coords[1]) if coords else None,
            # Sin video real, el ganado demo no puede publicarse (misma regla que la API).
            status="borrador" if livestock else "publicado", created_at=ago(raw, "postedHours"),
        ))
        db.flush()
        count += 1
    db.commit()
    return count


def seed_muro(db: Session, items: list[dict]) -> int:
    if db.scalar(select(func.count(Post.id))):
        return 0
    count = 0
    for raw in reversed(items):  # el más reciente queda con el id mayor
        body = str(raw.get("text") or raw.get("body") or "")
        if not body:
            continue
        user = demo_user(db, str(raw.get("author") or "Usuario demo"), str(raw.get("municipio") or ""))
        post = Post(author_id=user.id, body=body, created_at=ago(raw))
        db.add(post)
        db.flush()
        for c in raw.get("comments") or []:
            if isinstance(c, dict) and c.get("text"):
                db.add(Comment(post_id=post.id, author_id=demo_user(db, str(c.get("author") or "Usuario demo")).id,
                               body=str(c["text"]), created_at=ago(c)))
        count += 1
    db.commit()
    return count


def seed_forums(db: Session, forums: list[dict]) -> int:
    if db.scalar(select(func.count(ForumThread.id))):
        return 0
    count = 0
    for forum in forums:
        category = str(forum.get("slug") or forum.get("name") or "general")[:60]
        for raw in forum.get("threads") or []:
            if not (isinstance(raw, dict) and raw.get("title")):
                continue
            user = demo_user(db, str(raw.get("author") or "Usuario demo"))
            thread = ForumThread(author_id=user.id, title=str(raw["title"])[:140], category=category,
                                 body=str(raw.get("body") or raw["title"]), created_at=ago(raw))
            db.add(thread)
            db.flush()
            for reply in raw.get("replies") or []:
                if isinstance(reply, dict) and (reply.get("text") or reply.get("body")):
                    author = demo_user(db, str(reply.get("author") or "Usuario demo"))
                    db.add(ForumReply(thread_id=thread.id, author_id=author.id,
                                      body=str(reply.get("text") or reply.get("body")), created_at=ago(reply)))
            count += 1
    db.commit()
    return count


def promote(db: Session, phone: str, role: str) -> None:
    key = keyed_hash(clean_phone(phone))
    user = db.scalar(select(User).where(User.phone_hash == key))
    if not user:
        user = User(phone_hash=key, verification=SellerVerification())
        db.add(user)
    user.role = role
    db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description="Semilla de AnimalTrat+")
    parser.add_argument("--promote", nargs=2, metavar=("TELEFONO", "ROL"))
    args = parser.parse_args()
    init_db()
    with SessionLocal() as db:
        if args.promote:
            phone, role = args.promote
            if role not in ("user", "moderator", "admin"):
                parser.error("ROL debe ser user, moderator o admin")
            promote(db, phone, role)
            print(f"Rol {role} asignado")
            return
        print(f"Productos: {seed_products(db, load('catalog.json'))}")
        if settings.is_dev:
            print(f"Anuncios demo: {seed_market(db, load('market.json'))}")
            print(f"Publicaciones demo: {seed_muro(db, load('muro.json'))}")
            print(f"Temas demo: {seed_forums(db, load('foros.json'))}")
        else:
            print("ENV no es dev: no se cargan datos demo.")


if __name__ == "__main__":
    main()
