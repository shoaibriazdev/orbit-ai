"""Media processing service (FastAPI). M1: health/capability reporting + ffprobe.

The video pipeline (transcription, cuts, captions, reframing, rendering) is added in Milestone 3.
Internal service: bind to 127.0.0.1 or a private Docker network only.
"""

from __future__ import annotations

import importlib.util
import os
import shutil

from fastapi import FastAPI

from .probe import tool_version

app = FastAPI(title="AI Social OS media service", version="0.1.0")


def _gpu() -> dict:
    """Detect NVIDIA GPU without requiring torch: nvidia-smi presence + CTranslate2 CUDA count if installed."""
    info: dict = {"nvidiaSmi": shutil.which("nvidia-smi") is not None, "cudaDevices": 0}
    if importlib.util.find_spec("ctranslate2"):
        try:
            import ctranslate2  # type: ignore

            info["cudaDevices"] = ctranslate2.get_cuda_device_count()
        except Exception:  # pragma: no cover - depends on drivers
            pass
    return info


@app.get("/health")
def health() -> dict:
    ffmpeg = tool_version("ffmpeg")
    ffprobe = tool_version("ffprobe")
    gpu = _gpu()
    requested = os.environ.get("MEDIA_DEVICE", "auto")
    device = "cuda" if requested == "cuda" or (requested == "auto" and gpu["cudaDevices"] > 0) else "cpu"
    return {
        "ok": ffmpeg is not None and ffprobe is not None,
        "service": "media",
        "version": app.version,
        "tools": {"ffmpeg": ffmpeg, "ffprobe": ffprobe, "autoEditor": shutil.which("auto-editor") is not None},
        "libraries": {
            "fasterWhisper": importlib.util.find_spec("faster_whisper") is not None,
            "sceneDetect": importlib.util.find_spec("scenedetect") is not None,
            "openCv": importlib.util.find_spec("cv2") is not None,
        },
        "device": device,
        "gpu": gpu,
        "pipeline": {"probe": "implemented", "transcribe": "implemented", "edit": "in the Orbit API", "render": "in the Orbit API"},
    }


# ---------- Speech to text, for captions and short clips (called by the Orbit API only) ----------
import threading  # noqa: E402

from fastapi import HTTPException  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

_models: dict = {}
_lock = threading.Lock()


class TranscribeIn(BaseModel):
    path: str
    language: str | None = Field(default=None, max_length=8)
    model: str = Field(default="small", pattern="^(tiny|base|small|medium)$")


def _inside_storage(path: str) -> str:
    root = os.path.realpath(os.environ.get("STORAGE_DIR", "./data/storage"))
    real = os.path.realpath(path)
    if not real.startswith(root + os.sep) or not os.path.isfile(real):
        raise HTTPException(400, "The file must be inside Orbit's storage folder")
    return real


@app.post("/transcribe")
def transcribe(body: TranscribeIn) -> dict:
    """Words and sentences with times. Runs on this machine; the audio never leaves it."""
    real = _inside_storage(body.path)
    if importlib.util.find_spec("faster_whisper") is None:
        raise HTTPException(503, "Speech to text is not installed in the media service")
    from faster_whisper import WhisperModel
    import subprocess
    import numpy as np

    gpu = _gpu()["cudaDevices"] > 0 and os.environ.get("MEDIA_DEVICE", "auto") != "cpu"
    with _lock:  # one model in memory at a time, one transcription at a time
        key = (body.model, gpu)
        if key not in _models:
            _models.clear()
            _models[key] = WhisperModel(body.model, device="cuda" if gpu else "cpu", compute_type="float16" if gpu else "int8")
        engine = _models[key]
        pcm = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", real, "-vn", "-ar", "16000", "-ac", "1", "-f", "f32le", "-"],
                             check=True, capture_output=True, timeout=3600).stdout
        if not pcm:
            raise HTTPException(400, "The file has no sound")
        segments, info = engine.transcribe(np.frombuffer(pcm, dtype="<f4"), language=body.language or None, word_timestamps=True, vad_filter=True)
        out = []
        for s in segments:
            out.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip(),
                        "words": [{"start": round(w.start, 2), "end": round(w.end, 2), "text": w.word.strip()} for w in (s.words or [])]})
    return {"language": info.language, "duration": round(info.duration, 2), "segments": out}
