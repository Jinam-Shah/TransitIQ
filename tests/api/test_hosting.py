"""Running on a small free host (D-041): the pre-built timetable, low-memory reloads, the model
read from Postgres, the caller's address behind a proxy, and the stop index's lower peak."""

from __future__ import annotations

import io
import tarfile
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("pandas")

from transitiq_api.transit.data import BOSTON, TransitData, pack, unpack  # noqa: E402
from transitiq_api.transit.gtfs import Timetable, build  # noqa: E402


@pytest.fixture(scope="module")
def compact(gtfs_zip, tmp_path_factory) -> Path:
    out = tmp_path_factory.mktemp("compact")
    build(gtfs_zip, out)
    return out


@pytest.fixture
def served(compact):
    """A local HTTP server handing out the archive, counting downloads."""
    body = pack(compact)
    hits = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            hits.append(self.path)
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_port}/timetable.tar.gz", hits
    srv.shutdown()


def test_archive_round_trip_and_refuses_extra_files(compact, tmp_path):
    unpack(pack(compact), tmp_path / "a")
    assert Timetable(tmp_path / "a").trip_id == Timetable(compact).trip_id
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        tar.add(compact / "timetable.json", arcname="timetable.json")
        tar.add(compact / "timetable.npz", arcname="../timetable.npz")
    with pytest.raises(ValueError, match="unexpected"):
        unpack(buf.getvalue(), tmp_path / "b")
    assert not (tmp_path / "timetable.npz").exists()


class Clock:
    def __init__(self, when: str):
        self.t = datetime.fromisoformat(when).replace(tzinfo=BOSTON).timestamp()

    def __call__(self):
        return self.t


def test_prebuilt_download_and_night_reload(served, tmp_path):
    url, hits = served
    clock = Clock("2026-12-29T14:00")
    data = TransitData(tmp_path, None, prebuilt_url=url, low_memory=True, clock=clock)
    data.load_now()
    assert data.ready and data.error is None and len(hits) == 1
    assert data.tt.max_days == 2
    assert not (tmp_path / "MBTA_GTFS.zip").exists()  # nothing built here
    clock.t += 25 * 3600  # a day later, but 3 pm: a small host waits for the night
    data.ensure()
    assert data._thread is None or not data._thread.is_alive()
    assert len(hits) == 1
    clock.t += 13 * 3600  # 4 am the next day
    data.ensure()
    data._thread.join(10)
    assert data.ready and len(hits) == 2


def test_low_memory_waits_at_most_36_hours(served, tmp_path):
    url, hits = served
    clock = Clock("2026-12-29T07:00")
    data = TransitData(tmp_path, None, prebuilt_url=url, low_memory=True, clock=clock)
    data.load_now()
    clock.t += 37 * 3600  # 8 pm two days later: too old to wait for the night
    data.ensure()
    data._thread.join(10)
    assert len(hits) == 2 and data.ready


def test_a_failed_download_keeps_the_old_timetable(served, tmp_path):
    url, _ = served
    clock = Clock("2026-12-29T04:00")
    data = TransitData(tmp_path, None, prebuilt_url=url, clock=clock)
    data.load_now()
    old = data.tt
    data.prebuilt_url = "http://127.0.0.1:9/nothing.tar.gz"
    (tmp_path / "compact" / "timetable.npz").unlink()
    data.load_now()
    assert data.tt is old and "ConnectError" in data.error


def test_stop_index_pairs_match_the_full_computation(compact):
    import numpy as np
    from transitiq_api.transit.stops import _stop_routes

    tt = Timetable(compact)
    trip_of_row = np.repeat(np.arange(len(tt.starts) - 1), np.diff(tt.starts))
    full = np.unique(np.stack([tt.st["stop"], tt.trip_route[trip_of_row]], axis=1), axis=0)
    assert _stop_routes(tt, chunk=7) == {tuple(x) for x in full.tolist()}


def test_client_ip_behind_a_proxy():
    from starlette.requests import Request
    from transitiq_api.deps import client_ip

    def req(xff=None):
        headers = [(b"x-forwarded-for", xff.encode())] if xff else []
        return Request({"type": "http", "headers": headers, "client": ("10.0.0.5", 1)})

    assert client_ip(req("6.6.6.6, 203.0.113.9"), 1) == "203.0.113.9"  # the proxy's entry
    assert client_ip(req("6.6.6.6, 203.0.113.9"), 0) == "10.0.0.5"  # no proxy: the peer
    assert client_ip(req(None), 1) == "10.0.0.5"


def test_model_published_to_postgres_and_loaded_by_the_api(pg_url, model_dir, tmp_path):
    import psycopg
    from transitiq_api.config import Settings
    from transitiq_api.main import _load_planner
    from transitiq_pipelines.gold.publish_pg import publish_model

    files, size = publish_model(model_dir, pg_url)
    assert files == len([p for p in model_dir.iterdir() if p.is_file()]) and size > 0
    assert publish_model(tmp_path / "none", pg_url) == (0, 0)
    target = tmp_path / "model"
    settings = Settings(database_url=pg_url, model_dir=target, model_from_db=True)
    planner = _load_planner(settings)
    assert planner is not None and (target / "manifest.json").exists()
    with psycopg.connect(pg_url) as conn:  # publishing again replaces, never duplicates
        publish_model(model_dir, pg_url)
        n = conn.execute("SELECT count(*) FROM ml.model_files").fetchone()[0]
    assert n == files


def test_security_headers(make_client):
    c = make_client(None)
    r = c.get("/v1/live/status")
    for k in ("X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"):
        assert k in r.headers
    assert r.headers["Content-Security-Policy"] == "default-src 'none'; frame-ancestors 'none'"
    assert "Content-Security-Policy" not in c.get("/docs").headers  # Swagger UI uses a CDN
