"""Tenant-scoped database access for the media service (same RLS rules as the API)."""

from __future__ import annotations

import json
import os
from contextlib import contextmanager

import psycopg


def _url() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


@contextmanager
def tenant(org_id: str):
    with psycopg.connect(_url()) as conn:
        with conn.transaction():
            conn.execute("select set_config('app.org_id', %s, true)", (org_id,))
            yield conn


def mark_run(conn, run_id: str | None, status: str, error: str | None = None) -> None:
    if not run_id:
        return
    if status == "running":
        conn.execute(
            "update job_runs set status = 'running', started_at = now(), attempts = attempts + 1 where id = %s",
            (run_id,),
        )
    else:
        conn.execute(
            "update job_runs set status = %s, error = %s, finished_at = now() where id = %s",
            (status, error, run_id),
        )


def save_probe(org_id: str, asset_id: str, run_id: str | None, metadata: dict | None, error: str | None) -> None:
    with tenant(org_id) as conn:
        if error is None:
            conn.execute(
                "update media_assets set metadata = %s, probe_status = 'done', probe_error = null where id = %s",
                (json.dumps(metadata or {}), asset_id),
            )
            mark_run(conn, run_id, "done")
        else:
            conn.execute(
                "update media_assets set probe_status = 'failed', probe_error = %s where id = %s",
                (error[:300], asset_id),
            )
            mark_run(conn, run_id, "failed", error[:300])
