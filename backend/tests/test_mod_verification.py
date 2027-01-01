import io

from PIL import Image
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal, utcnow
from app.models import AccessLog, SellerVerification
from app.routers.verification import CONSENT_VERSION, purge_expired_ine


def photo(color="red") -> bytes:
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "CamaraSecreta"
    Image.new("RGB", (120, 90), color).save(out, "JPEG", exif=exif)
    return out.getvalue()


def test_mod_routes_forbidden_for_users(client, login):
    user, uid = login()
    calls = [("get", "/api/mod/verifications"), ("get", f"/api/mod/verifications/{uid}/ine/front"),
             ("post", f"/api/mod/verifications/{uid}/approve"), ("get", "/api/mod/listings"),
             ("get", "/api/mod/reports")]
    for method, url in calls:
        assert getattr(client, method)(url).status_code == 401, url
        assert getattr(user, method)(url).status_code == 403, url


def test_verification_flow_encrypts_logs_and_purges(login, client):
    seller, uid = login()
    mod, mod_id = login(role="moderator")
    assert seller.post("/api/me/verification/selfie", files={"file": ("a.jpg", photo())}).status_code == 200
    files = {"front": ("f.jpg", photo("blue")), "back": ("b.jpg", photo("green"))}
    no_consent = seller.post("/api/me/verification/ine", files=files,
                             data={"consent_version": CONSENT_VERSION, "consent": "false"})
    assert no_consent.status_code == 422
    r = seller.post("/api/me/verification/ine", files=files,
                    data={"consent_version": CONSENT_VERSION, "consent": "true"})
    assert r.status_code == 200 and r.json()["status"] == "en_revision", r.text

    with SessionLocal() as db:
        record = db.get(SellerVerification, uid)
        path = settings.media_dir / record.ine_front_enc_path
        selfie = record.selfie_media_id
    assert path.read_bytes().startswith(b"gAAAA")  # cifrado Fernet
    public = client.get(f"/api/media/{selfie}/file")
    assert public.status_code == 200 and b"CamaraSecreta" not in public.content

    doc = mod.get(f"/api/mod/verifications/{uid}/ine/front")
    assert doc.status_code == 200 and doc.headers["cache-control"] == "no-store"
    with SessionLocal() as db:
        log = db.scalars(select(AccessLog).where(AccessLog.action == "leer_ine_front")).one()
        assert (log.actor_id, log.subject_user_id) == (mod_id, uid)

    assert mod.post(f"/api/mod/verifications/{uid}/approve").status_code == 200
    with SessionLocal() as db:
        record = db.get(SellerVerification, uid)
        assert 29 <= (record.ine_purge_at - utcnow()).days <= 30
        assert purge_expired_ine(db) == 0
        record.ine_purge_at = utcnow()
        db.commit()
        assert purge_expired_ine(db) == 1
        assert record.ine_front_enc_path is None and record.status == "verificado"
    assert not path.exists()


def test_ine_refused_without_key(login, monkeypatch):
    monkeypatch.setattr(settings, "ine_key", "")
    seller, _ = login()
    r = seller.post("/api/me/verification/ine", files={"front": ("f", photo()), "back": ("b", photo())},
                    data={"consent_version": CONSENT_VERSION, "consent": "true"})
    assert r.status_code == 503


def test_community_reports_and_moderation(login, client):
    user, _ = login()
    mod, _ = login(role="moderator")
    post = user.post("/api/posts", json={"body": "Hola"}).json()
    for _ in range(2):
        reacted = user.put(f"/api/posts/{post['id']}/reaction", json={"kind": "like"})
    assert reacted.json()["reactions"] == {"like": 1}
    assert user.post(f"/api/posts/{post['id']}/comments", json={"body": "Yo también"}).status_code == 201
    thread = user.post("/api/forum/threads", json={"title": "Pregunta", "body": "¿Qué alimento?"}).json()
    assert user.post(f"/api/forum/threads/{thread['id']}/replies", json={"body": "Maíz"}).status_code == 201
    report = user.post("/api/reports", json={"target_type": "post", "target": str(post["id"]), "reason": "spam"})
    assert report.status_code == 201
    resolved = mod.post(f"/api/mod/reports/{report.json()['id']}/resolve", json={"action": "ocultar"})
    assert resolved.status_code == 200
    assert client.get("/api/posts").json() == []


def test_otp_attempts_and_rate_limit(client):
    phone = {"phone": "2229999999"}
    assert client.post("/api/auth/otp/request", json=phone).status_code == 202
    for _ in range(5):
        assert client.post("/api/auth/otp/verify", json={**phone, "code": "abcdef"}).status_code == 422
    statuses = [client.post("/api/auth/otp/request", json=phone).status_code for _ in range(3)]
    assert statuses == [202, 202, 429]
