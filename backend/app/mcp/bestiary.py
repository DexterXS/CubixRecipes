"""Private Bestiary cloud draft adapters for authenticated, server-bound MCP."""
from __future__ import annotations

import os
import re
from typing import Any
from urllib.parse import urlencode, urlsplit, urlunsplit

from app.storage.bestiary_drafts import DraftNotFound, bestiary_store_for_context

BESTIARY_TOOL_NAMES = frozenset({
    'list_bestiary_drafts', 'get_bestiary_draft', 'create_bestiary_draft', 'update_bestiary_draft',
})


def _view_path(server_id: str, draft_id: str, *, edit: bool = False) -> str:
    fields = {'workspace': 'bestiary', 'server': server_id, 'draft': draft_id}
    if edit:
        fields['mode'] = 'edit'
    return '/?' + urlencode(fields)


def _absolute_url(path: str) -> str | None:
    # Only use a trusted deployment's configured public frontend URL. Do not
    # infer it from untrusted request headers, tool inputs or backend hostname.
    value = os.environ.get('FRONTEND_PUBLIC_URL', '').strip()
    if not value or any(char.isspace() or ord(char) < 32 or ord(char) == 127 for char in value):
        return None
    try:
        url = urlsplit(value)
        if (
            url.scheme != 'https' or not url.netloc or not url.hostname
            or url.username is not None or url.password is not None
            or url.port not in (None, 443) or url.path not in ('', '/')
            or url.query or url.fragment
            or not re.fullmatch(r'[A-Za-z0-9.-]+', url.hostname)
        ):
            return None
    except ValueError:
        return None
    return urlunsplit((url.scheme, url.netloc, '/', urlsplit(path).query, ''))


def _with_link(draft: dict[str, Any], server_id: str) -> dict[str, Any]:
    view_path = _view_path(server_id, draft['id'])
    edit_path = _view_path(server_id, draft['id'], edit=True)
    return {
        **draft,
        'server_id': server_id,
        'view_path': view_path,
        'edit_path': edit_path,
        'view_url': _absolute_url(view_path),
        'edit_url': _absolute_url(edit_path),
        'edit_target': 'Open Bestiary draft in CubixRecipes',
    }


def call_bestiary(context: Any, user_id: int, name: str, args: Any) -> dict[str, Any]:
    store = bestiary_store_for_context(context, user_id)
    server_id = str(context.server_id)
    try:
        if name == 'list_bestiary_drafts':
            return {'server_id': server_id, 'drafts': [_with_link(draft, server_id) for draft in store.list()]}
        if name == 'get_bestiary_draft':
            draft = store.get(args.id)
        elif name == 'create_bestiary_draft':
            draft = store.create(args.model_dump())
        elif name == 'update_bestiary_draft':
            draft = store.update(args.id, args.model_dump(exclude={'id'}))
        else:
            raise ValueError('Unknown Bestiary tool')
    except DraftNotFound as exc:
        raise ValueError('Owned bestiary draft not found') from exc
    return _with_link(draft, server_id)


def bestiary_link_summary(value: dict[str, Any]) -> str:
    """Provide displayable Markdown links alongside unchanged structured payloads."""
    rows = value.get('drafts', [value])
    if not rows:
        return 'No Bestiary cloud drafts are saved for this account and server.'
    output = ['Bestiary cloud drafts (private; not published to Minecraft):']
    for draft in rows:
        # Filename is display text, not Markdown, and can never become a URL.
        name = re.sub(r'[\[\]()*_!<>\`\\]', '', draft['filename'])
        links = []
        if draft.get('view_url'):
            links.append(f"[View book]({draft['view_url']})")
            links.append(f"[Edit draft]({draft['edit_url']})")
        else:
            links.append(f"View: {draft['view_path']}")
            links.append(f"Edit: {draft['edit_path']}")
        output.append(f"- {name} (v{draft['revision']}) — " + ' · '.join(links))
    return '\n'.join(output)
