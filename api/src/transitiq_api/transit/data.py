"""Keeps the MBTA schedule loaded and fresh, in a background thread (D-037).

On start the API uses `gtfs_zip` if given (tests, offline), else downloads the MBTA feed into
`gtfs_dir` when it is missing or more than a day old, rebuilds the compact arrays when the
feed is newer than them, and loads them. Until that finishes (a minute on a laptop) journey
requests get a 503 saying so; requests after a day trigger the next refresh while the old
timetable keeps answering.

On a small host (Render's free 512 MB, 0.1 CPU; D-041) the compact arrays are not built
here: `prebuilt_url` points at the archive GitHub Actions builds every morning
(`transitiq-api build-timetable`), which is downloaded instead. With `low_memory` the old
timetable is dropped before the new one loads (a few seconds of "loading" at night rather
than two timetables in memory), and reloads wait for 3-6 am Boston time.
"""

from __future__ import annotations

import ctypes
import gc
import io
import logging
import tarfile
import threading
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

from transitiq_api.transit.gtfs import FORMAT, Timetable, build
from transitiq_api.transit.raptor import Network
from transitiq_api.transit.stops import StopIndex

log = logging.getLogger(__name__)
MAX_AGE = 24 * 3600
LATEST = 36 * 3600  # low-memory mode: reload by then even outside the night window
BOSTON = ZoneInfo("America/New_York")
ARCHIVE_FILES = ("timetable.json", "timetable.npz")


def _release_memory() -> None:
    """Give freed memory back to the system (glibc keeps it otherwise)."""
    gc.collect()
    try:
        ctypes.CDLL("libc.so.6").malloc_trim(0)
    except (OSError, AttributeError):  # not glibc (Windows, macOS, musl)
        pass


def pack(compact: Path) -> bytes:
    """The compact timetable as a .tar.gz (what `build-timetable` publishes)."""
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name in ARCHIVE_FILES:
            tar.add(compact / name, arcname=name)
    return buf.getvalue()


def unpack(data: bytes, out: Path) -> None:
    """Write the archive's two files into `out`, refusing anything else in it."""
    out.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        members = {m.name: m for m in tar.getmembers()}
        if set(members) != set(ARCHIVE_FILES) or not all(m.isfile() for m in members.values()):
            raise ValueError(f"unexpected timetable archive contents: {sorted(members)}")
        for name in ARCHIVE_FILES:
            tmp = out / (name + ".part")
            with tar.extractfile(members[name]) as src, tmp.open("wb") as dst:
                while chunk := src.read(1 << 20):
                    dst.write(chunk)
            tmp.replace(out / name)


def _stale(folder: Path) -> bool:
    """A build written by an older version of build() (missing fields): redo it."""
    try:
        with (folder / "timetable.json").open("r", encoding="utf-8") as f:
            head = f.read(64)
        return f'"format": {FORMAT}' not in head
    except OSError:
        return True


class TransitData:
    def __init__(
        self,
        folder: Path,
        url: str | None,
        zip_path: Path | None = None,
        prebuilt_url: str | None = None,
        low_memory: bool = False,
        clock=time.time,
    ):
        self.folder = folder
        self.url = url
        self.zip_path = zip_path
        self.prebuilt_url = prebuilt_url
        self.low_memory = low_memory
        self.clock = clock
        self.tt: Timetable | None = None
        self.places: StopIndex | None = None
        self.net: Network | None = None
        self.error: str | None = None
        self.loaded_at = 0.0
        self._loading = False
        self._lock = threading.Lock()
        self._build = threading.Lock()  # one load at a time, even when asked twice
        self._thread: threading.Thread | None = None

    @property
    def ready(self) -> bool:
        return self.tt is not None

    def ensure(self) -> None:
        """Start a (re)load in the background if none is running and the data is old."""
        with self._lock:
            age = self.clock() - self.loaded_at
            if self._loading or (self.tt is not None and age < MAX_AGE):
                return
            if self.tt is not None and self.low_memory and age < LATEST:
                hour = datetime.fromtimestamp(self.clock(), BOSTON).hour
                if not 3 <= hour < 6:
                    return
            if self.tt is None and not (self.url or self.zip_path or self.prebuilt_url):
                return
            self._loading = True
            self._thread = threading.Thread(target=self._load, name="gtfs-load", daemon=True)
            self._thread.start()

    def load_now(self) -> None:
        """Load in this thread (or wait for the background load already running)."""
        with self._lock:
            running = self._thread if self._loading else None
            if running is None:
                self._loading = True
        if running is not None:
            running.join()
        else:
            self._load()

    def _load(self) -> None:
        with self._build:
            self._load_locked()

    def _load_locked(self) -> None:
        try:
            self.folder.mkdir(parents=True, exist_ok=True)
            out = self.folder / "compact"
            if self.prebuilt_url and self.zip_path is None:
                self._download_prebuilt(out)
            else:
                self._build_here(out)
            if self.low_memory and self.tt is not None:
                self.tt = self.net = self.places = None  # one timetable in memory at a time
                _release_memory()
            tt = Timetable(out)
            tt.max_days = 2 if self.low_memory else 3
            net = Network(tt)
            places = StopIndex(tt)
            self.tt, self.net, self.places, self.error = tt, net, places, None
            self.loaded_at = self.clock()
            _release_memory()
            log.info("timetable ready: %d stops, %d trips", len(tt.stop_id), len(tt.trip_id))
        except Exception as exc:  # keep serving the old timetable, if any
            self.error = f"{type(exc).__name__}: {exc}"
            log.exception("timetable load failed")
        finally:
            with self._lock:
                self._loading = False

    def _download_prebuilt(self, out: Path) -> None:
        npz = out / "timetable.npz"
        if npz.exists() and self.clock() - npz.stat().st_mtime < MAX_AGE and not _stale(out):
            return
        r = httpx.get(self.prebuilt_url, timeout=120, follow_redirects=True)
        r.raise_for_status()
        unpack(r.content, out)
        if _stale(out):
            raise ValueError("the published timetable was built by another version; rebuild it")
        log.info("downloaded the pre-built timetable (%d KB)", len(r.content) >> 10)

    def _build_here(self, out: Path) -> None:
        source = self.zip_path or self.folder / "MBTA_GTFS.zip"
        if self.zip_path is None and (
            not source.exists() or self.clock() - source.stat().st_mtime > MAX_AGE
        ):
            tmp = source.with_suffix(".part")
            with httpx.stream("GET", self.url, timeout=120, follow_redirects=True) as r:
                r.raise_for_status()
                with tmp.open("wb") as f:
                    for chunk in r.iter_bytes(1 << 20):
                        f.write(chunk)
            tmp.replace(source)
            log.info("downloaded the MBTA schedule (%d MB)", source.stat().st_size >> 20)
        npz = out / "timetable.npz"
        if not npz.exists() or npz.stat().st_mtime < source.stat().st_mtime or _stale(out):
            log.info("building the timetable: %s", build(source, out))
