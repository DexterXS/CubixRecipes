import base64
import gzip
import hashlib
import json

import pytest

from app.machines.bootstrap import initialize_legacy_seed


def seed(source, server="a"):
    raw = json.dumps(source).encode()
    return json.dumps({"serverId": server, "sha256": hashlib.sha256(raw).hexdigest(),
                       "base64": base64.b64encode(gzip.compress(raw)).decode()})


def test_one_time_seed_targets_only_selected_server_and_keeps_edits(monkeypatch, tmp_path):
    project = [{"type": "page", "id": "p", "name": "Legacy", "template": "", "slots": []}]
    monkeypatch.setenv("CUBIX_MACHINE_LEGACY_SEED", seed(project))
    assert initialize_legacy_seed(tmp_path, {"a", "b"}) == 1
    path = tmp_path / "servers/a/machine_catalog.json"
    before = path.read_bytes()
    templates = json.loads(before)["templates"]
    assert sum(t["adapter"]["kind"] == "legacy" for t in templates) == 1
    assert any(t["adapter"]["kind"] == "verified" for t in templates)
    assert not (tmp_path / "servers/b/machine_catalog.json").exists()
    assert initialize_legacy_seed(tmp_path, {"a", "b"}) is None
    assert path.read_bytes() == before


def test_seed_rejects_unknown_server_or_wrong_digest(monkeypatch, tmp_path):
    monkeypatch.setenv("CUBIX_MACHINE_LEGACY_SEED", seed([{}], "missing"))
    with pytest.raises(ValueError):
        initialize_legacy_seed(tmp_path, {"a"})
    payload = json.loads(seed([{}]))
    payload["sha256"] = "0"*64
    monkeypatch.setenv("CUBIX_MACHINE_LEGACY_SEED", json.dumps(payload))
    with pytest.raises(ValueError):
        initialize_legacy_seed(tmp_path, {"a"})
    assert not list(tmp_path.rglob("machine_catalog.json"))
