"""Process-safe JSON persistence.

Several processes touch the same files (orchestrator, Telegram bot, FastAPI
server, sidecar run, and the user editing by hand), so every write is:
  1. guarded by a cross-process file lock (<file>.lock), and
  2. atomic: written to a temp file in the same directory, then os.replace()'d.

Readers never see a half-written file. On Windows os.replace() can briefly fail
while another process has the target open, so it is retried.
"""
from __future__ import annotations

import copy
import json
import os
import tempfile
import time
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator
from zoneinfo import ZoneInfo

from filelock import FileLock

DEFAULT_TZ = ZoneInfo(os.environ.get("SIMMER_TZ", "Asia/Kuala_Lumpur"))
LOCK_TIMEOUT_SEC = 15


def now_iso() -> str:
    return datetime.now(DEFAULT_TZ).isoformat(timespec="seconds")


def _lock_for(path: Path) -> FileLock:
    return FileLock(str(path) + ".lock", timeout=LOCK_TIMEOUT_SEC)


def read_json(path: Path, default: Any = None) -> Any:
    """Read JSON without locking (writes are atomic, so reads are always consistent)."""
    path = Path(path)
    for attempt in range(5):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except FileNotFoundError:
            return copy.deepcopy(default)
        except PermissionError:
            time.sleep(0.05 * (attempt + 1))
        except json.JSONDecodeError as e:
            raise ValueError(f"Invalid JSON in {path}: {e}") from e
    raise PermissionError(f"Could not read {path}")


def atomic_replace(src: Path | str, dst: Path | str) -> None:
    """Replace `dst` with `src` atomically, retrying transient Windows sharing locks."""
    for attempt in range(20):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            time.sleep(0.05 * (attempt + 1))
    raise PermissionError(f"Could not replace {dst}")


def _atomic_write(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.write("\n")
            f.flush()
            os.fsync(f.fileno())
        atomic_replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def write_json(path: Path, data: Any) -> None:
    path = Path(path)
    with _lock_for(path):
        _atomic_write(path, data)


@contextmanager
def locked_json(path: Path, default: Any = None) -> Iterator[Any]:
    """Read-modify-write under one lock:

        with locked_json(IDEAS_FILE) as doc:
            doc["ideas"].append(...)
    """
    path = Path(path)
    with _lock_for(path):
        data = read_json(path, default)
        if data is None:
            data = {} if default is None else copy.deepcopy(default)
        yield data
        _atomic_write(path, data)
