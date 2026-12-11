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
        "pipeline": {"probe": "implemented", "transcribe": "pending (M3)", "edit": "pending (M3)", "render": "pending (M3)"},
    }
