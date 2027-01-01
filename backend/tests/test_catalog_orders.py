import re


def codes(r):
    return [p["code"] for p in r.json()["items"]]


def test_search_accent_insensitive_and_by_code(client):
    assert codes(client.get("/api/products?q=bascula")) == ["AT-BS-03"]
    assert codes(client.get("/api/products?q=BÁSCULA")) == ["AT-BS-03"]
    assert codes(client.get("/api/products?q=at-cm-01")) == ["AT-CM-01"]
    assert codes(client.get("/api/products?category=basculas")) == ["AT-BS-03"]
    assert codes(client.get("/api/products?species=gallinas")) == ["AT-CM-01"]
    assert codes(client.get("/api/products?q=%25")) == []  # comodín escapado
    assert codes(client.get("/api/products?sort=price_desc&page_size=1")) == ["AT-BS-03"]


def test_public_product_hides_internal_fields(client):
    body = client.get("/api/products/at-cm-01")
    assert body.status_code == 200
    assert "SECRETO" not in body.text and "cost" not in body.json()


ORDER = {"customer_name": "Ana Pérez", "whatsapp": "222 123 4567", "municipio": "atlixco",
         "total_mxn": 1, "items": [{"code": "AT-CM-01", "qty": 2, "price_mxn": 1, "unit_price_mxn": 0.01}]}


def test_order_recomputes_prices(client):
    r = client.post("/api/orders", json=ORDER)
    assert r.status_code == 201, r.text
    assert r.json()["total_mxn"] == 478
    assert r.json()["items"][0]["unit_price_mxn"] == 239
    assert re.fullmatch(r"AT-P-\d{6}-[A-Z0-9]{4}", r.json()["folio"])


def test_order_validation(client):
    for patch in ({"whatsapp": "123"}, {"municipio": "Guadalajara"}, {"items": []},
                  {"items": [{"code": "AT-CM-01", "qty": 0}]}, {"items": [{"code": "AT-XX-99", "qty": 1}]}):
        assert client.post("/api/orders", json={**ORDER, **patch}).status_code == 422, patch


def test_order_rate_limit(client):
    statuses = [client.post("/api/orders", json=ORDER).status_code for _ in range(6)]
    assert statuses == [201] * 5 + [429]


def test_security_headers_and_origin(client):
    r = client.get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert client.post("/api/orders", json=ORDER, headers={"Origin": "https://evil.example"}).status_code == 403
    ok = client.post("/api/orders", json=ORDER, headers={"Origin": "http://localhost:8080"})
    assert ok.status_code == 201
