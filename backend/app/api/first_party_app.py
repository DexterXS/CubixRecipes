"""Optional first-party rendering of the published frontend; never proxies APIs."""
from __future__ import annotations

import os
import re
import secrets
from dataclasses import dataclass
from time import time
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

APP_PATH = '/app/'
TRIAL_STATE_PREFIX = 'app-v1:'
STATE_MAX_AGE = 600
MAX_BODY_BYTES = 16 * 1024 * 1024

# Vite currently produces flat, fingerprinted JS and CSS. Do not serve unknown
# public files, arbitrary URL paths, the service worker or a SPA fallback as JS.
_ASSET_NAME = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]*-[A-Za-z0-9_-]{8,}\.(?:js|css)\Z')
_TYPES = {
    'html': ('text/html',),
    'js': ('text/javascript', 'application/javascript', 'application/x-javascript'),
    'css': ('text/css',),
    'json': ('application/json', 'text/json'),
    'csv': ('text/csv', 'text/plain', 'application/csv', 'application/octet-stream'),
    'png': ('image/png',),
}
_PUBLIC = {
    'version.json': 'json',
    'itempanel.csv': 'csv',
    'itempanel-atlas.json': 'json',
    'itempanel-atlas.png': 'png',
}


@dataclass(frozen=True)
class TrialOrigins:
    backend: str
    frontend: str

    @property
    def callback(self) -> str:
        return self.backend + '/api/auth/google/callback'

    @property
    def app_url(self) -> str:
        return self.backend + APP_PATH


def _https_origin(value: str) -> str | None:
    try:
        # Reject credentials, explicit ports, escaped names, query/fragment,
        # and path components. The source is deployment configuration alone.
        parts = urlsplit(value.strip())
        if (
            parts.scheme != 'https'
            or not parts.hostname
            or not re.fullmatch(r'[A-Za-z0-9.-]+', parts.netloc)
            or parts.path not in ('', '/')
            or parts.query
            or parts.fragment
            or '?' in value
            or '#' in value
            or '\\' in value
        ):
            return None
        return 'https://' + parts.netloc.lower()
    except ValueError:
        return None


def configured_trial_origins() -> TrialOrigins | None:
    backend = _https_origin(os.environ.get('APP_PUBLIC_URL', ''))
    frontend = _https_origin(os.environ.get('FRONTEND_PUBLIC_URL', ''))
    if not backend or not frontend or backend == frontend:
        return None
    origins = TrialOrigins(backend, frontend)
    explicit_callback = os.environ.get('GOOGLE_REDIRECT_URI', '').strip()
    if explicit_callback and explicit_callback != origins.callback:
        # The trial uses the existing registered backend callback only.
        return None
    return origins


def make_trial_state_payload() -> str:
    return f'{TRIAL_STATE_PREFIX}{int(time())}:{secrets.token_urlsafe(32)}'


def is_trial_state(value: str | None) -> bool:
    return bool(value and value.startswith(TRIAL_STATE_PREFIX))


def trial_state_is_fresh(signed_state: str) -> bool:
    try:
        payload = signed_state.rsplit('.', 1)[0]
        prefix, issued_at, nonce = payload.split(':')
        age = int(time()) - int(issued_at)
        return (
            prefix == TRIAL_STATE_PREFIX[:-1]
            and 0 <= age <= STATE_MAX_AGE
            and bool(re.fullmatch(r'[A-Za-z0-9_-]{43}', nonce))
        )
    except (ValueError, TypeError):
        return False


async def _load(path: str, kind: str, cache_control: str, request_origin: str) -> Response:
    origins = configured_trial_origins()
    if not origins or request_origin != origins.backend:
        raise HTTPException(404, 'First-party trial unavailable')
    # Never forward request headers, cookies, credentials, query parameters or
    # redirects. A fresh client also prevents accidental upstream cookie reuse.
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=5.0),
            follow_redirects=False,
            trust_env=False,
        ) as client:
            async with client.stream(
                'GET', origins.frontend + path,
                headers={'Accept-Encoding': 'identity'},
            ) as upstream:
                if upstream.status_code == 404:
                    raise HTTPException(404, 'Published frontend file not found')
                if upstream.status_code != 200:
                    raise HTTPException(502, 'Published frontend unavailable')
                media_type = upstream.headers.get('content-type', '').partition(';')[0].strip().lower()
                if media_type not in _TYPES[kind]:
                    raise HTTPException(502, 'Unexpected published frontend content')
                length = upstream.headers.get('content-length')
                if length is not None and (not length.isdecimal() or int(length) > MAX_BODY_BYTES):
                    raise HTTPException(502, 'Published frontend file too large')
                content = bytearray()
                async for chunk in upstream.aiter_bytes(chunk_size=65536):
                    content.extend(chunk)
                    if len(content) > MAX_BODY_BYTES:
                        raise HTTPException(502, 'Published frontend file too large')
    except httpx.HTTPError:
        raise HTTPException(502, 'Published frontend unavailable') from None
    # No upstream response headers (Location, Set-Cookie, etc.) are relayed.
    # Private caching also prevents a shared cache reusing a backend session.
    return Response(
        content=bytes(content),
        media_type=_TYPES[kind][0],
        headers={
            'Cache-Control': cache_control,
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
        },
    )


def make_first_party_app_router(public_origin) -> APIRouter:
    router = APIRouter(include_in_schema=False)

    @router.get('/app')
    @router.get(APP_PATH)
    async def app_shell(request: Request):
        return await _load('/', 'html', 'no-store', public_origin(request))

    @router.get('/assets/{filename}')
    async def app_asset(filename: str, request: Request):
        if not _ASSET_NAME.fullmatch(filename):
            raise HTTPException(404, 'Unknown frontend asset')
        return await _load('/assets/' + filename, filename.rsplit('.', 1)[1], 'private, max-age=31536000, immutable', public_origin(request))

    # Exact paths only: do not claim arbitrary paths outside the trial.
    @router.get('/version.json')
    async def app_version(request: Request):
        return await _load('/version.json', _PUBLIC['version.json'], 'no-store', public_origin(request))

    @router.get('/itempanel.csv')
    async def app_csv(request: Request):
        return await _load('/itempanel.csv', _PUBLIC['itempanel.csv'], 'private, max-age=60', public_origin(request))

    @router.get('/itempanel-atlas.json')
    async def app_atlas(request: Request):
        return await _load('/itempanel-atlas.json', _PUBLIC['itempanel-atlas.json'], 'private, max-age=60', public_origin(request))

    @router.get('/itempanel-atlas.png')
    async def app_atlas_image(request: Request):
        return await _load('/itempanel-atlas.png', _PUBLIC['itempanel-atlas.png'], 'private, max-age=60', public_origin(request))

    # The viewer contains public application code only, never archive data.
    # The actual preview resources are protected by /api/admin/nei3d.
    @router.get('/app/nei3d-viewer/{path:path}')
    async def app_nei3d_viewer(path: str, request: Request):
        allowed = {
            'index.html': 'html',
            'viewer.js': 'js',
            'asset-loader.js': 'js',
            'cube-overlay.js': 'js',
            'vendor/build/three.module.min.js': 'js',
            'vendor/examples/jsm/controls/OrbitControls.js': 'js',
            'vendor/examples/jsm/loaders/OBJLoader.js': 'js',
        }
        kind = allowed.get(path)
        if not kind:
            raise HTTPException(404, 'Unknown viewer asset')
        return await _load('/nei3d-viewer/' + path, kind, 'no-store', public_origin(request))

    return router
