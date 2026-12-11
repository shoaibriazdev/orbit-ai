"""ffprobe wrapper. Never passes user strings through a shell; paths are passed as argv items."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path


class ProbeError(Exception):
    pass


def tool_version(name: str) -> str | None:
    exe = shutil.which(name)
    if not exe:
        return None
    try:
        out = subprocess.run([exe, "-version"], capture_output=True, text=True, timeout=10).stdout
        return out.splitlines()[0] if out else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def probe(path: str | Path, timeout: int = 60) -> dict:
    p = Path(path)
    if not p.is_file():
        raise ProbeError(f"file not found: {p.name}")
    exe = shutil.which("ffprobe")
    if not exe:
        raise ProbeError("ffprobe is not installed")
    try:
        res = subprocess.run(
            [exe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", "--", str(p)],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as exc:
        raise ProbeError("ffprobe timed out") from exc
    if res.returncode != 0:
        raise ProbeError((res.stderr or "ffprobe failed").strip()[:300])
    data = json.loads(res.stdout or "{}")
    return summarize(data)


def summarize(data: dict) -> dict:
    fmt = data.get("format", {})
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    out: dict = {
        "container": fmt.get("format_name"),
        "durationSec": _num(fmt.get("duration")),
        "bitRate": _int(fmt.get("bit_rate")),
        "hasVideo": video is not None,
        "hasAudio": audio is not None,
    }
    if video:
        fps = video.get("avg_frame_rate") or video.get("r_frame_rate") or "0/1"
        num, _, den = fps.partition("/")
        rotation = 0
        for sd in video.get("side_data_list", []) or []:
            if "rotation" in sd:
                rotation = int(sd["rotation"])
        out.update(
            {
                "videoCodec": video.get("codec_name"),
                "width": video.get("width"),
                "height": video.get("height"),
                "fps": round(float(num) / float(den), 3) if den and float(den) else None,
                "pixFmt": video.get("pix_fmt"),
                "rotation": rotation,
            }
        )
        w, h = video.get("width") or 0, video.get("height") or 0
        if rotation in (90, -90, 270, -270):
            w, h = h, w
        out["orientation"] = "vertical" if h > w else "horizontal" if w > h else "square"
    if audio:
        out.update(
            {
                "audioCodec": audio.get("codec_name"),
                "sampleRate": _int(audio.get("sample_rate")),
                "channels": audio.get("channels"),
            }
        )
    return out


def _num(v):
    try:
        return round(float(v), 3)
    except (TypeError, ValueError):
        return None


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None
