import subprocess

import pytest

from app.services import video

needs_ffmpeg = pytest.mark.skipif(not video.ffmpeg_available(), reason="ffmpeg/ffprobe no instalados")


def make_video(path, seconds, size="320x240"):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=duration={seconds}:size={size}:rate=5",
         "-f", "lavfi", "-i", f"sine=duration={seconds}", "-metadata", "location=+19.0000-098.2000/",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(path)],
        check=True, timeout=180,
    )
    return path


@needs_ffmpeg
def test_duration_validation(tmp_path):
    assert video.validate(make_video(tmp_path / "ok.mp4", 70)).duration_s == pytest.approx(70, abs=0.5)
    for seconds, code in ((20, "video_muy_corto"), (100, "video_muy_largo")):
        with pytest.raises(video.MediaError) as exc:
            video.validate(make_video(tmp_path / f"{seconds}.mp4", seconds))
        assert exc.value.code == code


def upload(c, data: bytes, kind: str, chunk: int = 100_000):
    media_id = c.post("/api/uploads", json={"kind": kind, "size": len(data)}).json()["id"]
    for n in range(0, (len(data) + chunk - 1) // chunk):
        assert c.put(f"/api/uploads/{media_id}/chunks/{n}", content=data[n * chunk:(n + 1) * chunk]).status_code == 200
    return media_id, c.post(f"/api/uploads/{media_id}/complete")


@needs_ffmpeg
def test_chunked_video_upload_end_to_end(login, tmp_path, client):
    seller, _ = login(verification="verificado")
    media_id, done = upload(seller, make_video(tmp_path / "v.mp4", 65, "1280x720").read_bytes(), "video")
    assert done.status_code == 202, done.text
    status = seller.get(f"/api/media/{media_id}/status").json()
    assert status["status"] == "listo", status
    assert (status["width"], status["height"]) == (1280, 720)
    assert client.get(f"/api/media/{media_id}/file").status_code == 404  # aún no es público

    code = seller.post("/api/listings", json={"kind": "ganado", "title": "Borrego Dorper", "price_mxn": 5000,
                                              "municipio": "Tepeaca"}).json()["code"]
    seller.post(f"/api/listings/{code}/media", json={"media_id": media_id, "slot": 5})
    assert seller.patch(f"/api/listings/{code}/publish").status_code == 200
    out = client.get(f"/api/media/{media_id}/file")
    assert out.status_code == 200 and b"+19.0000" not in out.content
    assert client.get(f"/api/media/{media_id}/poster").status_code == 200


def test_upload_limits_and_sniffing(login):
    user, _ = login()
    assert user.post("/api/uploads", json={"kind": "video", "size": 301 * 1024 * 1024}).status_code == 413
    assert user.post("/api/uploads", json={"kind": "image", "size": 16 * 1024 * 1024}).status_code == 413
    media_id = user.post("/api/uploads", json={"kind": "image", "size": 4}).json()["id"]
    assert user.put(f"/api/uploads/{media_id}/chunks/0", content=b"12345").status_code == 413
    assert upload(user, b"<html>no soy foto</html>", "image")[1].status_code == 415


def test_missing_ffmpeg_fails_gracefully(login, monkeypatch):
    monkeypatch.setattr(video.settings, "ffprobe_bin", "no-existe-ffprobe")
    user, _ = login()
    media_id, done = upload(user, b"\x00\x00\x00\x18ftypisom" + b"0" * 100, "video")
    assert done.status_code == 202
    assert user.get(f"/api/media/{media_id}/status").json()["error_code"] == "ffmpeg_no_disponible"
