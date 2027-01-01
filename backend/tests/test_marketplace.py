import uuid

from app.db import SessionLocal
from app.models import ListingMedia, Media, SellerVerification

LISTING = {"kind": "ganado", "title": "Becerro destetado", "price_mxn": 14800, "municipio": "Atlixco",
           "lat": 18.912345, "lng": -98.437891}


def add_video(owner_id: int, status: str = "listo", duration: float = 70.0) -> str:
    with SessionLocal() as db:
        media = Media(id=uuid.uuid4().hex, owner_id=owner_id, kind="video", status=status, duration_s=duration)
        db.add(media)
        db.commit()
        return media.id


def create(c, **extra):
    r = c.post("/api/listings", json={**LISTING, **extra})
    assert r.status_code == 201, r.text
    return r.json()["code"]


def attach(c, code, media_id, slot=5):
    return c.post(f"/api/listings/{code}/media", json={"media_id": media_id, "slot": slot})


def errors(response):
    return response.json()["detail"]["errors"]


def test_radius_validation(client):
    base = "/api/listings?lat=19.0&lng=-98.2&radius_km="
    assert client.get(base + "4").status_code == 422
    assert client.get(base + "101").status_code == 422
    assert client.get(base + "5").status_code == 200
    assert client.get(base + "100").status_code == 200
    assert client.get("/api/listings?radius_km=20").status_code == 422


def test_livestock_requires_verified_seller(login):
    seller, uid = login()
    code = create(seller)
    assert code == "AT-MK-01"
    assert attach(seller, code, add_video(uid)).status_code == 201
    r = seller.patch(f"/api/listings/{code}/publish")
    assert r.status_code == 409 and errors(r) == ["vendedor_no_verificado"]


def test_livestock_requires_processed_video(login):
    seller, uid = login(verification="verificado")
    code = create(seller)
    r = seller.patch(f"/api/listings/{code}/publish")
    assert r.status_code == 409 and "falta_video_vista_5" in errors(r)
    attach(seller, code, add_video(uid, status="procesando"))
    assert "video_no_listo" in errors(seller.patch(f"/api/listings/{code}/publish"))
    attach(seller, code, add_video(uid, duration=40))
    assert errors(seller.patch(f"/api/listings/{code}/publish")) == ["video_duracion_invalida"]
    with SessionLocal() as db:
        assert db.query(ListingMedia).count() == 1  # se reemplaza la vista, no se duplica


def test_publish_allowed_and_public_privacy(login, client):
    seller, uid = login(verification="verificado")
    code = create(seller, phone="2221234567", status="publicado")
    assert client.get(f"/api/listings/{code}").status_code == 404  # borrador
    attach(seller, code, add_video(uid))
    r = seller.patch(f"/api/listings/{code}/publish")
    assert r.status_code == 200 and r.json()["status"] == "publicado"

    for url in (f"/api/listings/{code}", "/api/listings?lat=19.0&lng=-98.3&radius_km=50"):
        text = client.get(url).text
        assert code in text
        for secret in ("phone", "lat", "lng", "18.91", "-98.44", "222100"):
            assert secret not in text.replace("belated", ""), (secret, url)
    assert client.get("/api/listings?lat=19.0&lng=-98.3&radius_km=50").json()["items"][0]["distance_km"] > 0
    assert client.get("/api/listings?lat=20.5&lng=-97.0&radius_km=5").json()["total"] == 0

    # Si pierde la verificación, el ganado deja de mostrarse.
    with SessionLocal() as db:
        db.get(SellerVerification, uid).status = "suspendido"
        db.commit()
    assert client.get(f"/api/listings/{code}").status_code == 404


def test_equipment_publishes_without_video_and_ownership(login):
    seller, _ = login()
    other, other_id = login()
    code = create(seller, kind="equipo", title="Comedero usado")
    assert other.patch(f"/api/listings/{code}/publish").status_code == 404
    assert attach(other, code, add_video(other_id)).status_code == 404
    assert attach(seller, code, add_video(other_id)).status_code == 422  # archivo ajeno
    assert seller.patch(f"/api/listings/{code}/publish").status_code == 200


def test_rejected_listing_cannot_bypass_moderation(login):
    seller, uid = login(verification="verificado")
    mod, _ = login(role="moderator")
    code = create(seller)
    attach(seller, code, add_video(uid))
    seller.patch(f"/api/listings/{code}/publish")
    assert mod.post(f"/api/mod/listings/{code}/reject").json()["status"] == "rechazado"
    for _ in range(2):  # reemplazar el video y republicar sigue esperando moderación
        attach(seller, code, add_video(uid))
        assert seller.patch(f"/api/listings/{code}/publish").json()["status"] == "en_revision"
    assert mod.post(f"/api/mod/listings/{code}/approve").json()["status"] == "publicado"
