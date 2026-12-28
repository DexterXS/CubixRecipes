"""Actual site registration/Telegram endpoints against disposable auth+outbox DBs."""
import json
from base64 import b64encode
from types import SimpleNamespace
import pytest
from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from app.api.routes import create_app
from app.auth import google_admission as ga
from app.auth.permissions import ROOT_ADMIN_EMAIL
from app.auth.service import AuthService
from app.auth.role_policy import claim, review
from app.auth.database import IdentityClaimVersionRecord
from app.staff.telegram_bridge import BridgeStore, now_ts
from app.staff import identity_registration as registration

SECRET='fixture-bridge-secret-long-enough-123456789'
HEAD={'X-Staff-Bot-Secret':SECRET}
PREFIX='/api/personnel/telegram'
SHEET='fixture-sheet-id-long-enough-123'
INFO={'type':'service_account','token_uri':'https://oauth2.googleapis.com/token','client_email':'robot@fixture.iam.gserviceaccount.com','private_key_id':'fake-key-id'}

def make_fixture(tmp_path, monkeypatch):
    for key,value in {
        'AUTH_SESSION_SECRET':'fixture-key',
        'STAFF_SHEET_READ_CREDENTIALS':json.dumps(INFO),'STAFF_SHEET_ID':SHEET,
        'STAFF_TELEGRAM_BRIDGE_ENABLED':'true','STAFF_TELEGRAM_BRIDGE_SECRET':SECRET,
        'STAFF_SHEET_DIRECT_ENABLED':'true','DATABASE_URL':f'sqlite:///{tmp_path}/users.db',
        'CUBIXRECIPES_DATA_DIR':str(tmp_path)
    }.items():monkeypatch.setenv(key,value)
    emails={'trusted@example.test'}
    def fake_acl(info,sheet,now):
        body={'source':ga._fingerprint(info,sheet),'emails':sorted(ga._digest('email',e) for e in emails),
            'allowed_count':len(emails),'ignored_count':0,'checked_at':now,'expires_at':now+ga.TTL,'status':'valid'}
        return {**body,'preview_hash':ga._digest('preview',ga._canonical(body))}
    monkeypatch.setattr(ga,'read_acl',fake_acl)
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    applicant=auth.upsert_google_user({'sub':'applicant','email':'personal.applicant@example.test'})
    duplicate=auth.upsert_google_user({'sub':'duplicate','email':'distinct.person@example.test'})
    staff=auth.upsert_google_user({'sub':'staff','email':'staff@example.test'})
    database=BridgeStore(tmp_path/'.cubixrecipes_admin'/'personnel.sqlite3')
    app=create_app(config_path=str(tmp_path/'config.json'))
    def client(user=None):
        c=TestClient(app,base_url='https://testserver')
        if user:c.cookies.set('session',TimestampSigner('fixture-key').sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    def add_claim(user,nick='Future9',server='hitech'):
        with auth._require_session_factory()() as db:claim(db,user.id,nick,server)
    def link(uid,tid,notify=True):
        code=database.start_link(uid,notify)['code'];database.consume_code(tid,code,uid)
    return SimpleNamespace(app=app,auth=auth,root=root,applicant=applicant,duplicate=duplicate,staff=staff,
                           database=database,client=client,add_claim=add_claim,link=link,emails=emails)

@pytest.fixture
def fixture(tmp_path,monkeypatch):
    return make_fixture(tmp_path,monkeypatch)

def post(c,path,body=None,headers=HEAD):
    return c.post(PREFIX+path,json=body or {},headers=headers)
def ok(r):
    assert r.status_code==200,r.text
    return r.json()
def read(c,**values):
    return ok(post(c,'/identity/claims/read',{'telegram_id':11,**values}))
def decision(c,selected,**values):
    return post(c,'/identity/claims/review',{'telegram_id':11,'claim_id':selected['claim_id'],'version':selected['version'],
             'server_id':selected['server_id'],'decision':'approve',**values})
def notices(c):
    return ok(post(c,'/notifications/pull',{'limit':50}))['notifications']

def test_backlog_private_dedup_quiet_and_root_link(fixture):
    f=fixture;f.add_claim(f.applicant)
    # A legacy pending row without per-submission version is backfilled lazily.
    with f.auth._require_session_factory()() as db:
        db.delete(db.get(IdentityClaimVersionRecord,f.applicant.id));db.commit()
    with f.client(f.root) as admin, f.client() as c:
        assert notices(c)==[]
        f.link(f.staff.id,22)
        assert notices(c)==[]
        # Real browser start and bot consume for the root verified link.
        code=ok(post(admin,'/link/start',{'notifications_enabled':False},{}))['code']
        ok(post(c,'/link/consume',{'telegram_id':11,'code':code,'server_id':'hitech'}))
        assert notices(c)==[]
        f.database.settings(11,f.root.id,{'notifications_enabled':True,'zone':'UTC','quiet_start':'00:00','quiet_end':'23:59'})
        # No delivery while quiet; durable row materialized.
        assert notices(c)==[]
        with f.database.reader() as db:
            row=db.execute('SELECT * FROM staff_tg_outbox').fetchone();assert row is not None
            assert row['telegram_id']==11 and row['available_at']>=now_ts()
        f.database.settings(11,f.root.id,{'quiet_start':'','quiet_end':''})
        with f.database.transaction() as db:db.execute('UPDATE staff_tg_outbox SET available_at=0')
        found=notices(c);assert len(found)==1
        notice=found[0];assert notice['telegram_id']==11 and notice['payload']['nick']=='Future9'
        assert notice['payload']['action']=='identity_claim' and '@' not in json.dumps(notice['payload'])
        assert 'user_id' not in notice['payload'] and 'masked_email' not in notice['payload']
        assert notices(c)==[]
        ack={'id':notice['id'],'lease_token':notice['lease_token']}
        assert not ok(post(c,'/notifications/ack',ack))['duplicate']
        assert ok(post(c,'/notifications/ack',ack))['duplicate']
        assert notices(c)==[]
        f.add_claim(f.duplicate,'Mobile9','hitech-mobile')
        assert len(notices(c))==1

def test_root_detail_privacy_stale_and_replay(fixture):
    f=fixture;f.add_claim(f.applicant);f.add_claim(f.duplicate);f.link(f.root.id,11);f.link(f.staff.id,22)
    with f.client() as c,f.client(f.root) as admin:
        assert post(c,'/identity/claims/read',{'telegram_id':22}).status_code==403
        assert post(c,'/identity/claims/read',{'telegram_id':99}).status_code==403
        assert post(c,'/identity/claims/read',{'telegram_id':11},{'X-Staff-Bot-Secret':'wrong'}).status_code==401
        result=read(c)
        assert result['total']==2 and all('masked_email' not in x for x in result['claims'])
        old=result['claims'][0]
        detail=read(c,claim_id=old['claim_id'])['claims'][0]
        assert detail['duplicate_pending'] and detail['masked_email']=='p***t@e***e.test'
        assert 'personal.applicant' not in json.dumps(detail)
        f.add_claim(f.applicant) # identical reapplication invalidates old token
        assert decision(c,old).status_code==409
        fresh=read(c)['claims'][0];assert fresh['claim_id']!=old['claim_id']
        f.add_claim(f.applicant,'NewNick','hitech-mobile')
        assert decision(c,fresh).status_code==409
        current=read(c,server_id='hitech-mobile')['claims'][0]
        assert decision(c,current,telegram_id=22,role='admin').status_code==403
        assert decision(c,current,server_id='hitech').status_code==409
        out=ok(decision(c,current));assert out['status']=='verified' and out['role']=='default'
        assert decision(c,current,role='admin').status_code==409
        assert f.auth.get_user(f.applicant.id).role=='default'
        other=read(c)['claims'][0]
        ok(admin.post(f'/api/admin/users/{f.duplicate.id}/identity',json={'approve':False}))
        assert decision(c,other).status_code==409
        f.add_claim(f.duplicate,'Other9')
        assert read(c)['claims'][0]['claim_id']!=other['claim_id']

def test_manual_admission_explicit_and_google_unchanged(fixture):
    f=fixture;f.add_claim(f.applicant);f.add_claim(f.duplicate,'Other9');f.link(f.root.id,11)
    with f.client() as c,f.client(f.root) as admin:
        ok(admin.put('/api/admin/access',json={'whitelist_enabled':True,'whitelist_emails':[]}))
        data=read(c);assert data['can_admit_manually'] and data['claims'][0]['manual_admission_required']
        assert ok(decision(c,data['claims'][0],role='helper',admit=True))['admitted_manually']
        assert f.auth.get_user(f.applicant.id).role=='helper'
        whitelist=ok(admin.get('/api/admin/access'))
        assert whitelist['whitelist_emails']==['personal.applicant@example.test']
        endpoint='/api/admin/admission-policy'
        preview=ok(admin.post(endpoint+'/preview'))
        ok(admin.put(endpoint,json={'mode':'google_sheet','preview_hash':preview['preview_hash'],'confirm':True}))
        current=read(c);assert current['admission_mode']=='google_sheet' and not current['can_admit_manually']
        selected=current['claims'][0]
        assert decision(c,selected,admit=True).status_code==409
        assert read(c)['claims'][0]['claim_id']==selected['claim_id']
        assert ok(decision(c,selected))['status']=='verified'
        assert ok(admin.get('/api/admin/access'))==whitelist
        with f.client(f.duplicate) as denied:
            assert not ok(denied.get('/api/auth/me'))['access_allowed']
        f.add_claim(f.staff,'Third9')
        assert not ok(admin.post(f'/api/admin/users/{f.staff.id}/identity',json={'approve':True,'role':'helper','admit':True}))['admitted_manually']
        assert ok(admin.get('/api/admin/access'))==whitelist

def test_registration_snapshot_outage_defers_notice(fixture,monkeypatch):
    f=fixture;f.add_claim(f.applicant);f.link(f.root.id,11)
    from app.staff import store as domain
    from app.tests.test_staff_telegram import sample,ROOT
    f.database.personnel.change(0,lambda state:domain.apply_sync(state,sample(),ROOT,domain.digest(sample())))
    # An independently linked staff member and ordinary queued event.
    with f.auth._require_session_factory()() as db:
        claim(db,f.staff.id,'Example','hitech');review(db,f.staff.id,True,'helper')
    f.link(f.staff.id,22)
    with f.client() as c:
        notice=notices(c)[0]
        ok(post(c,'/notifications/nack',{'id':notice['id'],'lease_token':notice['lease_token']}))
        with f.database.transaction() as db:db.execute('UPDATE staff_tg_outbox SET available_at=0')
        with f.database.transaction() as db:
            db.execute('INSERT INTO staff_tg_outbox(event_id,member_id,telegram_id,user_id,payload,available_at) VALUES(?,?,?,?,?,?)',
                       ('fixture-ordinary','HiTech:example',22,f.staff.id,json.dumps({'kind':'Выговор'}),0))
        def unavailable(auth):raise RuntimeError('fixture auth database temporary error')
        monkeypatch.setattr(registration,'current_pending',unavailable)
        ordinary=notices(c)
        assert len(ordinary)==1 and ordinary[0]['event_key']=='fixture-ordinary'
        with f.database.reader() as db:
            row=db.execute("SELECT * FROM staff_tg_outbox WHERE event_id LIKE 'identity_claim:%'").fetchone()
            assert row['cancelled_at'] is None and row['delivered_at'] is None and row['available_at']>now_ts()
