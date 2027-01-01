import itertools
import os
import shutil
import tempfile
from pathlib import Path

# La configuración se lee al importar, así que el entorno va antes de importar app.
TMP = Path(tempfile.mkdtemp(prefix="animaltrat-test-"))
os.environ.update(
    ENV="dev", DATABASE_URL=f"sqlite:///{TMP / 'test.db'}", MEDIA_DIR=str(TMP / "media"),
    INE_ENCRYPTION_KEY="MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=", OTP_PROVIDER="console",
    JWT_SECRET="test-secret-test-secret-test-secret-123", PHONE_PEPPER="test-pepper",
    CORS_ORIGINS="http://localhost:8080", FFMPEG_BIN="ffmpeg", FFPROBE_BIN="ffprobe",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import security  # noqa: E402
from app.db import Base, SessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import SellerVerification, User  # noqa: E402
from app.seed import seed_products  # noqa: E402

PRODUCTS = [
    {"code": "AT-CM-01", "name": "Comedero de tolva", "category": "Comederos", "species": ["Gallinas"],
     "price_mxn": 239, "cost": 100, "supplier": "SECRETO"},
    {"code": "AT-BS-03", "name": "Báscula colgante", "category": "Básculas", "species": ["Bovinos"],
     "price_mxn": 899.5},
]


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    init_db()
    for bucket in (security.otp_phone_limit, security.otp_ip_limit, security.verify_ip_limit,
                   security.order_limit, security.write_limit):
        bucket.reset()
    with SessionLocal() as db:
        seed_products(db, PRODUCTS)
    yield


def pytest_sessionfinish():
    shutil.rmtree(TMP, ignore_errors=True)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


class CodeBox:
    code = ""

    def send(self, phone, code):
        CodeBox.code = code


@pytest.fixture
def login(monkeypatch):
    """Devuelve una función que crea un cliente con sesión iniciada por OTP."""
    monkeypatch.setitem(security.OTP_PROVIDERS, "console", CodeBox)
    phones = itertools.count(2221000000)

    def _login(role: str = "user", verification: str | None = None) -> tuple[TestClient, int]:
        c, phone = TestClient(app), str(next(phones))
        assert c.post("/api/auth/otp/request", json={"phone": phone}).status_code == 202
        r = c.post("/api/auth/otp/verify", json={"phone": phone, "code": CodeBox.code})
        assert r.status_code == 200, r.text
        uid = r.json()["id"]
        with SessionLocal() as db:
            db.get(User, uid).role = role
            if verification:
                db.get(SellerVerification, uid).status = verification
            db.commit()
        return c, uid

    return _login
