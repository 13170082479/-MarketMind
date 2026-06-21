from __future__ import annotations

import sys
from pathlib import Path


def ensure_runtime_paths() -> None:
    repo_root = Path(__file__).resolve().parents[4]
    engine_src = repo_root / "engine" / "src"
    api_src = repo_root / "apps" / "api" / "src"

    for path in (str(api_src), str(engine_src)):
        if path not in sys.path:
            sys.path.insert(0, path)

