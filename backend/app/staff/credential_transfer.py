"""One-time trusted bot→site transfer for read-only Google Sheets credentials.

Dedicated migration gate is enforced by the router. Stored encrypted with
a separately derived stable app key, no overwrite of a different credential,
never included in logs, status, archive or writable Sheets configuration.
"""
from pathlib import Path
import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3

class CredentialError(ValueError):pass

def _cipher():
    from cryptography.fernet import Fernet
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    material=os.environ.get('STAFF_SHEET_ENCRYPTION_SECRET')
    if not material and not any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        material=os.environ.get('AUTH_SESSION_SECRET')
    if not material:raise RuntimeError('Защищённое хранение недоступно')
    key=HKDF(algorithm=hashes.SHA256(),length=32,salt=b'CubixRecipes.StaffReader.v1',info=b'google-read-only-service-account').derive(material.encode())
    return Fernet(base64.urlsafe_b64encode(key))

def _canonical(d):return json.dumps(d,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def _normalize(raw,sheet):
    if not isinstance(raw,str) or not 1<=len(raw)<=65536 or not isinstance(sheet,str) or not re.fullmatch(r'[A-Za-z0-9_-]{20,128}',sheet):
        raise CredentialError('Некорректные данные подключения')
    try:
        info=json.loads(raw)
        if not isinstance(info,dict) or info.get('type')!='service_account' or info.get('token_uri')!='https://oauth2.googleapis.com/token':raise ValueError()
        if info.get('universe_domain','googleapis.com')!='googleapis.com':raise ValueError()
        if not isinstance(info.get('client_email'),str) or not re.fullmatch(r'[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com',info['client_email']):raise ValueError()
        if not isinstance(info.get('private_key'),str) or not isinstance(info.get('private_key_id'),str):raise ValueError()
        # Validate key and credential structure locally (does not issue OAuth).
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        key=serialization.load_pem_private_key(info['private_key'].encode(),password=None)
        if not isinstance(key,rsa.RSAPrivateKey) or key.key_size<2048:raise ValueError()
    except Exception:raise CredentialError('Некорректные данные подключения Google') from None
    return {'info':info,'sheet_id':sheet}

def _read(path):
    if not path or not path.is_file():return None
    c=sqlite3.connect(path,timeout=10)
    try:
        row=c.execute('SELECT sealed FROM staff_reader_config WHERE id=1').fetchone()
        return json.loads(_cipher().decrypt(row[0].encode())) if row else None
    finally:c.close()

def config(path):
    """Existing environment configuration wins only if complete; transferred
    storage is never combined with an unrelated env key or sheet ID."""
    raw=os.environ.get('STAFF_SHEET_READ_CREDENTIALS');sheet=os.environ.get('STAFF_SHEET_ID')
    if raw and sheet:return json.loads(raw),sheet
    stored=_read(path)
    if not stored:return None
    if sheet and stored['sheet_id']!=sheet:raise CredentialError('Несовместимые настройки источника')
    if raw and _canonical(json.loads(raw))!=_canonical(stored['info']):raise CredentialError('Несовместимые настройки источника')
    return stored['info'],stored['sheet_id']

def transfer(path:Path,payload):
    if not isinstance(payload,dict) or set(payload)!={'credential_json','sheet_id'}:raise CredentialError('Некорректные данные подключения')
    user=_normalize(payload['credential_json'],payload['sheet_id'])
    expected_sheet=os.environ.get('STAFF_SHEET_TRANSFER_EXPECTED_ID')
    expected_email=os.environ.get('STAFF_SHEET_TRANSFER_EXPECTED_EMAIL_SHA256')
    if not expected_sheet or not expected_email or not re.fullmatch(r'[0-9a-f]{64}',expected_email):raise RuntimeError('Ожидаемый источник переноса не настроен')
    if user['sheet_id']!=expected_sheet or not hmac.compare_digest(hashlib.sha256(user['info']['client_email'].strip().lower().encode()).hexdigest(),expected_email):
        raise CredentialError('Источник не совпадает с разрешённым переносом')
    candidate=_canonical(user);cipher=_cipher()
    raw=os.environ.get('STAFF_SHEET_READ_CREDENTIALS');sheet=os.environ.get('STAFF_SHEET_ID')
    if sheet and sheet!=user['sheet_id']:raise CredentialError('Источник уже настроен; перенос не заменяет подключение')
    if raw:
        try:matches=hmac.compare_digest(hashlib.sha256(_canonical(json.loads(raw))).digest(),hashlib.sha256(_canonical(user['info'])).digest())
        except Exception:matches=False
        if not matches:raise CredentialError('Источник уже настроен; перенос не заменяет подключение')
    path.parent.mkdir(parents=True,exist_ok=True)
    c=sqlite3.connect(path,timeout=15)
    try:
        c.execute('PRAGMA journal_mode=WAL');c.execute('PRAGMA synchronous=FULL')
        c.execute('CREATE TABLE IF NOT EXISTS staff_reader_config(id INTEGER PRIMARY KEY CHECK(id=1),sealed TEXT NOT NULL)')
        c.commit();c.execute('BEGIN IMMEDIATE')
        row=c.execute('SELECT sealed FROM staff_reader_config WHERE id=1').fetchone()
        if row:
            try:existing=_canonical(json.loads(cipher.decrypt(row[0].encode())))
            except Exception:raise RuntimeError('Защищённое хранение недоступно') from None
            if not hmac.compare_digest(hashlib.sha256(existing).digest(),hashlib.sha256(candidate).digest()):
                raise CredentialError('Источник уже настроен; перенос не заменяет подключение')
            c.commit();return {'stored':True,'duplicate':True,'configured':True}
        c.execute('INSERT INTO staff_reader_config VALUES(1,?)',(cipher.encrypt(candidate).decode(),))
        c.commit();return {'stored':True,'duplicate':False,'configured':True}
    except BaseException:c.rollback();raise
    finally:c.close()

def verify_transferred(path):
    stored=_read(path)
    if not stored:return False
    current=config(path)
    if not current:return False
    info,sheet=current
    if _canonical(stored)!=_canonical({'info':info,'sheet_id':sheet}):return False
    expected=os.environ.get('STAFF_SHEET_TRANSFER_EXPECTED_EMAIL_SHA256','')
    target=os.environ.get('STAFF_SHEET_TRANSFER_EXPECTED_ID','')
    actual=hashlib.sha256(info['client_email'].strip().lower().encode()).hexdigest()
    return bool(target and sheet==target and expected and hmac.compare_digest(expected,actual))
