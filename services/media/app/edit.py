"""Offline rough cut. Run python -m app.edit INPUT NEW_DIRECTORY [--model tiny]."""
import argparse
import json
import math
import re
import subprocess
from pathlib import Path

from .probe import probe


def ffmpeg(folder, *args):
    return subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-n", *args], cwd=folder,
        capture_output=True, text=True, errors="replace", timeout=3600, check=True,
    ).stderr


def speech_ranges(log, duration):
    """Preserve 120 ms handles around detected pauses."""
    cursor, ranges = 0.0, []
    for event, value in re.findall(r"silence_(start|end): ([0-9.e+-]+)", log):
        point = float(value)
        if event == "start":
            if point > cursor + 0.08:
                ranges.append([cursor, min(duration, point + .12)])
        else:
            cursor = max(cursor, point - .12)
    if duration > cursor + .15:
        ranges.append([cursor, duration])
    return ranges or [[0, duration]]


def cleanup(words, ranges):
    """Only remove standalone English hesitations and exact adjacent repeated sentences."""
    remove, sentence, previous = [], [], []
    for word in words:
        token = word["text"].casefold().strip(".,?!")
        if token in {"um", "uh", "umm", "uhh"}:
            remove.append((word["start"], word["end"], "hesitation"))
            continue
        sentence.append((token, word))
        if word["text"].endswith((".", "!", "?")):
            if len(sentence) >= 4 and [w[0] for w in sentence] == [w[0] for w in previous]:
                remove.append((previous[0][1]["start"], previous[-1][1]["end"], "retake"))
            previous, sentence = sentence, []
    for start, end, _ in sorted(remove):
        if end <= start:
            continue
        ranges = [[x, y] for lo, hi in ranges for x, y in
                  ((lo, min(hi, start)), (max(end, lo), hi)) if y-x >= .08]
    if not ranges:
        raise ValueError("No usable speech left after cleanup")
    return ranges, remove


def transcript(source, model, device):
    from faster_whisper import WhisperModel
    engine = WhisperModel(model, device=device, compute_type="int8" if device == "cpu" else "float16")
    import numpy as np
    pcm = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(source),
                          "-vn", "-ar", "16000", "-ac", "1", "-f", "f32le", "-"],
                         check=True, capture_output=True, timeout=3600).stdout
    segments, _ = engine.transcribe(np.frombuffer(pcm, dtype="<f4"), word_timestamps=True)
    return [dict(start=w.start, end=w.end, text=w.word.strip()) for s in segments for w in s.words or []]


def stamp(seconds):
    minutes, ms = divmod(round(seconds * 1000), 60000)
    return f"{minutes//60:02}:{minutes%60:02}:{ms//1000:02},{ms%1000:03}"


def captions(words, ranges):
    cues, offset = [], 0.
    for lo, hi in ranges:
        for w in words:
            a, b = max(lo, w["start"]), min(hi, w["end"])
            if b > a and w["text"]:
                cues.append(f"{len(cues)+1}\n{stamp(offset+a-lo)} --> {stamp(offset+b-lo)}\n{w['text']}\n\n")
        offset += hi-lo
    return "".join(cues)


def edit(source, out, model=None, device="cpu", scenes=False, clean=False):
    source = Path(source).resolve()
    meta = probe(source)
    duration = meta["durationSec"]
    if not meta["hasVideo"] or not meta["hasAudio"] or not duration or not math.isfinite(duration):
        raise ValueError("A video with audio and known duration is required")
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=False)
    log = ffmpeg(out, "-i", str(source), "-vn", "-af", "silencedetect=n=-40dB:d=0.65", "-f", "null", "-")
    ranges = speech_ranges(log, duration)
    words = transcript(source, model, device) if model else []
    if clean and not words:
        raise ValueError("--clean requires a model and a spoken transcript")
    ranges, removed = cleanup(words, ranges) if clean else (ranges, [])
    boundaries = []
    if scenes:
        from scenedetect import detect, ContentDetector
        boundaries = [a.get_seconds() for a, _ in detect(str(source), ContentDetector())]
    plan = dict(source=source.name, seconds=duration, keep=ranges, removed=removed, words=words, scenes=boundaries)
    (out/"edit.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2), encoding="utf8")
    subs = captions(words, ranges)
    if subs:
        (out/"words.srt").write_text(subs, encoding="utf8")
    filters, pairs = [], []
    for i, (a,b) in enumerate(ranges):
        filters.extend([f"[0:v]trim={a}:{b},setpts=PTS-STARTPTS[v{i}]",
                        f"[0:a]atrim={a}:{b},asetpts=PTS-STARTPTS[a{i}]"])
        pairs.append(f"[v{i}][a{i}]")
    filters.append("".join(pairs) + f"concat=n={len(pairs)}:v=1:a=1[cut][audio]")
    filters.append("[audio]afftdn,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[sound]")
    (out/"graph.txt").write_text(";".join(filters), encoding="ascii")
    graph = ["-filter_complex", ";".join(filters)] if len(filters) < 150 else ["-/filter_complex", "graph.txt"]
    ffmpeg(out, "-i", str(source), *graph, "-map", "[cut]", "-map", "[sound]",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-c:a", "aac", "cut.mp4")
    for name, w, h in [("portrait", 540, 960), ("landscape", 960, 540)]:
        vf = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"
        if subs:
            vf += ",subtitles=words.srt"
        ffmpeg(out, "-i", "cut.mp4", "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p",
               "-preset", "veryfast", "-c:a", "copy", "-movflags", "+faststart", name+".mp4")
    ffmpeg(out, "-i", "landscape.mp4", "-vf", "thumbnail=30", "-frames:v", "1", "thumbnail.jpg")
    return plan


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source")
    parser.add_argument("out")
    parser.add_argument("--model")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument("--scenes", action="store_true")
    parser.add_argument("--clean", action="store_true")
    edit(**vars(parser.parse_args()))
