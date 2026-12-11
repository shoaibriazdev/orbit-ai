"""BullMQ worker for the `media` queue (jobs are added by the Node API).

Run:  python -m app.worker
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import signal
from urllib.parse import urlparse

from bullmq import Worker

from . import db
from .probe import ProbeError, probe

log = logging.getLogger("media-worker")


def redis_opts() -> dict:
    u = urlparse(os.environ.get("REDIS_URL", "redis://127.0.0.1:6379"))
    opts = {"host": u.hostname or "127.0.0.1", "port": u.port or 6379, "db": int(u.path.lstrip("/") or 0)}
    if u.password:
        opts["password"] = u.password
    if u.username:
        opts["username"] = u.username
    return opts


def handle_probe(data: dict) -> dict:
    org_id, asset_id, run_id, path = data["orgId"], data["assetId"], data.get("runId"), data["path"]
    storage_root = os.path.realpath(os.environ.get("STORAGE_DIR", "./data/storage"))
    real = os.path.realpath(path)
    if not real.startswith(storage_root + os.sep):
        db.save_probe(org_id, asset_id, run_id, None, "path outside storage directory")
        raise ProbeError("path outside storage directory")
    with db.tenant(org_id) as conn:
        db.mark_run(conn, run_id, "running")
    try:
        meta = probe(real)
    except ProbeError as exc:
        db.save_probe(org_id, asset_id, run_id, None, str(exc))
        raise
    db.save_probe(org_id, asset_id, run_id, meta, None)
    return meta


async def process(job, token):
    if job.name == "probe":
        return await asyncio.to_thread(handle_probe, job.data)
    raise ValueError(f"unknown media job: {job.name}")


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    worker = Worker("media", process, {"connection": redis_opts(), "concurrency": 2})
    log.info(json.dumps({"service": "media-worker", "msg": "started", "queue": "media"}))
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:  # Windows
            pass
    await stop.wait()
    await worker.close()


if __name__ == "__main__":
    asyncio.run(main())
