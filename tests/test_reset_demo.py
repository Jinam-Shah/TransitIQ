"""The nightly demo reset (D-042) against the web app's own table definitions."""

from __future__ import annotations

import os
import re
import uuid
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


def web_schema() -> str:
    text = (ROOT / "web" / "src" / "lib" / "db.ts").read_text(encoding="utf-8")
    return re.search(r"const SCHEMA = `(.*?)`;", text, flags=re.DOTALL).group(1)


@pytest.fixture
def db_url():
    base = os.environ.get("TEST_POSTGRES_URL")
    if not base:
        pytest.skip("TEST_POSTGRES_URL not set")
    psycopg = pytest.importorskip("psycopg")
    name = f"tiq_demo_{uuid.uuid4().hex[:8]}"
    with psycopg.connect(base, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    url = base.rsplit("/", 1)[0] + "/" + name
    yield url
    with psycopg.connect(base, autocommit=True) as admin:
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')


def test_reset_touches_only_the_demo_account(db_url):
    import importlib.util

    import psycopg

    spec = importlib.util.spec_from_file_location("reset_demo", ROOT / "scripts" / "reset_demo.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    assert mod.reset(db_url) == 0  # no web tables yet: nothing to do
    with psycopg.connect(db_url, autocommit=True) as conn:
        conn.execute(web_schema())
        for uid in ("demo:demo", "github:1"):
            conn.execute(
                "INSERT INTO app.commutes (user_id, label, origin, destination, arrive_by, days) "
                "VALUES (%s, 'mine', 'place-a', 'place-b', '08:00', '{1}')",
                (uid,),
            )
            conn.execute(
                "INSERT INTO app.guard_settings (user_id, email) VALUES (%s, 'x@example.com')",
                (uid,),
            )
    assert mod.reset(db_url) == 3
    assert mod.reset(db_url) == 3  # idempotent
    with psycopg.connect(db_url) as conn:
        demo = conn.execute(
            "SELECT label, guard FROM app.commutes WHERE user_id = 'demo:demo' ORDER BY label"
        ).fetchall()
        other = conn.execute("SELECT count(*) FROM app.commutes WHERE user_id = 'github:1'")
        settings = conn.execute("SELECT user_id FROM app.guard_settings").fetchall()
        assert len(demo) == 3 and not any(g for _, g in demo)
        assert other.fetchone()[0] == 1
        assert settings == [("github:1",)]
