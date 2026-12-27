"""Private singleton connection. Only ciphertext leaves this service for storage."""
import base64
import os
import re

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy.exc import IntegrityError

from app.auth.database import NickConnectionRecord

ORIGIN = 'https://nick.dexterxi.de'
ACCEPTED = {ORIGIN + x for x in ('', '/', '/api', '/api/', '/api/nicks', '/api/nicks/')}
ADMIN_RANKS = frozenset({'admin','senior_admin','deputy_manager','manager'})


class ConnectionUnavailable(Exception):
    pass


def _cipher():
    material = os.environ.get('NICKSYNC_ENCRYPTION_SECRET') or os.environ.get('AUTH_SESSION_SECRET')
    if not material:
        raise ConnectionUnavailable('Не настроено защищённое хранение ключа.')
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=b'CubixRecipes.NickSync.v1',
               info=b'encrypt-stored-upstream-bearer').derive(material.encode())
    return Fernet(base64.urlsafe_b64encode(key))


def _status(row):
    return {'base_url': ORIGIN, 'enabled': bool(row and row.enabled),
            'token_configured': bool(row and row.sealed)}


def status(factory):
    with factory() as db:
        return _status(db.get(NickConnectionRecord, 1))


def save(factory, data):
    if (not isinstance(data, dict) or set(data) - {'base_url','enabled','token'}
            or type(data.get('enabled')) is not bool
            or not isinstance(data.get('base_url'), str) or data['base_url'].strip() not in ACCEPTED):
        raise ValueError('Укажите HTTPS-адрес NickSync: ' + ORIGIN)
    token = data.get('token', '')
    if not isinstance(token, str) or (token and not re.fullmatch(r'[!-~]{1,2048}', token)):
        raise ValueError('Некорректный формат токена NickSync.')
    with factory() as db:
        row = db.get(NickConnectionRecord, 1, with_for_update=True)
        if not row:
            row = NickConnectionRecord(id=1)
            db.add(row)
        if token:
            row.sealed = _cipher().encrypt(token.encode('ascii')).decode('ascii')
        if data['enabled'] and not row.sealed:
            raise ValueError('Введите токен, прежде чем включать подключение.')
        row.enabled = data['enabled']
        try:
            db.commit()
        except IntegrityError:
            raise ConnectionUnavailable('Настройки изменились одновременно. Обновите страницу.') from None
        return _status(row)


def token_for_request(factory):
    with factory() as db:
        row = db.get(NickConnectionRecord, 1)
        if not row or not row.enabled or not row.sealed:
            raise ConnectionUnavailable('Справочник ников пока не подключён.')
        sealed = row.sealed
    try:
        return _cipher().decrypt(sealed.encode('ascii')).decode('ascii')
    except (InvalidToken, UnicodeError):
        raise ConnectionUnavailable('Администратору нужно заново сохранить токен NickSync.') from None
