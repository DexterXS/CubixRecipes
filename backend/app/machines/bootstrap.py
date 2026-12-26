"""One-time, server-scoped private legacy migration. No game data is written."""
from __future__ import annotations

import base64
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace

MAX_COMPRESSED = 512_000
MAX_DECOMPRESSED = 2_000_000


def initialize_legacy_seed(admin_dir: Path, server_ids: set[str]) -> int | None:
    raw = os.environ.get("CUBIX_MACHINE_LEGACY_SEED", "")
    if not raw:
        return None
    if len(raw) > MAX_COMPRESSED * 2:
        raise ValueError("Oversized legacy seed")
    payload = json.loads(raw)
    if not isinstance(payload, dict) or set(payload) != {"serverId", "sha256", "base64"}:
        raise ValueError("Invalid legacy seed")
    server = payload["serverId"]
    if not isinstance(server, str) or server not in server_ids or not server.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Unknown legacy seed server")
    directory = (Path(admin_dir) / "servers" / server).resolve()
    if directory.parent != (Path(admin_dir) / "servers").resolve():
        raise ValueError("Invalid legacy seed path")
    target = directory / "machine_catalog.json"
    if target.exists():
        return None
    compressed = base64.b64decode(payload["base64"], validate=True)
    if len(compressed) > MAX_COMPRESSED:
        raise ValueError("Oversized legacy seed")
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
        source = stream.read(MAX_DECOMPRESSED + 1)
    if len(source) > MAX_DECOMPRESSED or hashlib.sha256(source).hexdigest() != payload["sha256"]:
        raise ValueError("Invalid legacy seed digest or size")
    # Use exactly the same validation, storage guard, CAS and lock as the API.
    from app.machines.store import store_for_context
    store = store_for_context(SimpleNamespace(admin_data_dir=directory, server_id=server))
    if store.read()["revision"] != 0:
        return None
    from app.machines.adapters import adapter_catalog
    from app.machines.legacy_import import convert_legacy_project
    imported = convert_legacy_project(json.loads(source))
    store.change(0, "importCatalog", {"templates": adapter_catalog() + imported, "recipes": []})
    return len(imported)
