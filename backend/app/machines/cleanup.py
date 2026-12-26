"""Private explicit server-scoped archival of unused original legacy layouts.

No deletion, no public API, and no embedded user-specific selection. The
operator supplies the exact IDs for the cleanup and removes the environment
variable after verification; repeat starts are harmless.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
from types import SimpleNamespace

from app.machines.store import store_for_context, validate_legacy_cleanup_ids

MAX_ENV_BYTES=32_768


def _unique_pairs(pairs):
    result={}
    for key,value in pairs:
        if key in result:
            raise ValueError('Duplicate legacy cleanup key')
        result[key]=value
    return result


def archive_legacy_from_environment(admin_dir: Path, server_ids: set[str]) -> dict[str,int] | None:
    raw=os.environ.get('CUBIX_MACHINE_ARCHIVE_LEGACY','')
    if not raw:
        return None
    if len(raw.encode('utf-8'))>MAX_ENV_BYTES:
        raise ValueError('Oversized legacy cleanup request')
    payload=json.loads(raw,object_pairs_hook=_unique_pairs)
    if not isinstance(payload,dict) or set(payload)!={'serverId','ids'}:
        raise ValueError('Invalid legacy cleanup request')
    server=payload['serverId']
    if not isinstance(server,str) or server not in server_ids or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',server):
        raise ValueError('Unknown legacy cleanup server')
    ids=validate_legacy_cleanup_ids(payload['ids'])
    directory=(Path(admin_dir)/'servers'/server).resolve()
    if directory.parent!=(Path(admin_dir)/'servers').resolve() or directory.name!=server:
        raise ValueError('Invalid legacy cleanup path')
    store=store_for_context(SimpleNamespace(admin_data_dir=directory,server_id=server))
    return store.archive_initial_legacy(ids)
