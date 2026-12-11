"""Run every test against a throwaway copy of the studio so real config/state is never touched.

SIMMER_ROOT must be set before core.paths is imported, hence module-level setup.
"""
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
TMP_ROOT = Path(tempfile.mkdtemp(prefix="simmer_test_"))
for d in ("config", "memory", "state", ".agents"):
    if (REPO / d).exists():
        shutil.copytree(REPO / d, TMP_ROOT / d,
                        ignore=shutil.ignore_patterns("settings.yaml", "*.lock", "*.tmp", "office_state.json"))
os.environ["SIMMER_ROOT"] = str(TMP_ROOT)
os.environ["PYTHONPATH"] = str(REPO) + os.pathsep + os.environ.get("PYTHONPATH", "")
sys.path.insert(0, str(REPO))


@pytest.fixture
def fresh_intake():
    from core import paths
    paths.CREATORS_FILE.write_text(json.dumps({"version": 1, "creators": []}), encoding="utf-8")
    paths.IDEAS_FILE.write_text(json.dumps({"version": 1, "ideas": []}), encoding="utf-8")
    yield paths


@pytest.fixture
def fresh_state():
    from agents import state_manager
    yield state_manager.init_state(force=True)


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(TMP_ROOT, ignore_errors=True)
