"""Tests use real ffmpeg/ffprobe on generated sample media (no mocks)."""

import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.probe import ProbeError, probe

pytestmark = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")


@pytest.fixture(scope="module")
def sample_video(tmp_path_factory):
    out = tmp_path_factory.mktemp("media") / "sample.mp4"
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30:duration=2",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-shortest",
            "-c:v", "mpeg4", "-c:a", "aac", str(out),
        ],
        check=True,
    )
    return out


def test_probe_vertical_video(sample_video):
    m = probe(sample_video)
    assert m["hasVideo"] and m["hasAudio"]
    assert (m["width"], m["height"]) == (720, 1280)
    assert m["orientation"] == "vertical"
    assert 1.8 <= m["durationSec"] <= 2.2
    assert m["fps"] == 30


def test_probe_rejects_non_media(tmp_path):
    bad = tmp_path / "fake.mp4"
    bad.write_bytes(b"not a video")
    with pytest.raises(ProbeError):
        probe(bad)


def test_probe_missing_file(tmp_path):
    with pytest.raises(ProbeError):
        probe(tmp_path / "missing.mp4")


def test_health_endpoint():
    r = TestClient(app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["device"] in ("cpu", "cuda")
    assert body["pipeline"]["probe"] == "implemented"


def test_transcribe_refuses_files_outside_storage(tmp_path, monkeypatch):
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path / "storage"))
    (tmp_path / "storage").mkdir()
    outside = tmp_path / "secret.txt"
    outside.write_text("not for you")
    r = TestClient(app).post("/transcribe", json={"path": str(outside)})
    assert r.status_code == 400
    assert "storage folder" in r.json()["detail"]
