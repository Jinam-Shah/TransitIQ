"""Reset the shared demo account (D-042): its saved trips go back to three examples and
anything else it stored (Guard settings, devices, notices) is removed.

Run nightly by .github/workflows/schedules.yml against the hosted database, or by hand:

    python scripts/reset_demo.py "postgresql://..."      (or DATABASE_URL in the environment)

Touches only rows whose user_id is the demo account; does nothing if the web app has not
created its tables yet.
"""

from __future__ import annotations

import os
import sys

import psycopg

DEMO_USER = "demo:demo"
EXAMPLES = [
    # label, origin, destination, arrive_by, ISO days
    ("Work (LMA to Alewife)", "place-lngmd", "place-alfcl", "09:00", [1, 2, 3, 4, 5]),
    ("Evening class", "place-harsq", "place-kencl", "18:30", [2, 4]),
    ("Saturday flight", "place-sstat", "place-aport", "10:00", [6]),
]
TABLES = ("notification_log", "push_subscriptions", "guard_settings", "commutes")


def reset(url: str) -> int:
    with psycopg.connect(url) as conn, conn.transaction():
        if conn.execute("SELECT to_regclass('app.commutes')").fetchone()[0] is None:
            print("app.commutes does not exist yet; nothing to reset")
            return 0
        for table in TABLES:
            if conn.execute("SELECT to_regclass(%s)", (f"app.{table}",)).fetchone()[0]:
                conn.execute(f"DELETE FROM app.{table} WHERE user_id = %s", (DEMO_USER,))  # noqa: S608
        for label, origin, destination, arrive_by, days in EXAMPLES:
            conn.execute(
                "INSERT INTO app.commutes (user_id, label, origin, destination, arrive_by, days, "
                "guard) VALUES (%s, %s, %s, %s, %s, %s, false)",
                (DEMO_USER, label, origin, destination, arrive_by, days),
            )
    print(f"demo account reset: {len(EXAMPLES)} example trips")
    return len(EXAMPLES)


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("DATABASE_URL", "")
    if not target:
        sys.exit("usage: reset_demo.py <postgres url>  (or set DATABASE_URL)")
    reset(target)
