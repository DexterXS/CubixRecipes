"""Website identity claims through the verified staff Telegram link.

Registration is auth-domain state, not a personnel request. Outbox payloads
carry opaque per-submission IDs and game nick/server only.
"""
from __future__ import annotations

import json

from app.auth.identity_claims import SERVERS, StaleClaim, claim_token, pending_by_token, pending_snapshot
from app.auth.permissions import normalize_email
from app.auth.ranks import RANKS
from app.auth.role_policy import review
from app.staff import store as domain, source
from app.staff.telegram_bridge import quiet_until, state_read

EVENT_PREFIX = "identity_claim:"


def current_pending(auth):
    auth.ensure_connected()
    with auth._require_session_factory()() as session:
        return pending_snapshot(session)


def _manual_access(access):
    mode = access.admission_mode()
    if mode != "manual":
        return mode, False, set()
    config = access.load()
    return mode, bool(config.whitelist_enabled), {normalize_email(email) for email in config.whitelist_emails}


def _public_claim(claim, members, manual_enabled, manual_emails):
    member = members.get(claim["server"] + ":" + claim["nick"].casefold())
    suggested, role_name = "default", None
    if member and member.get("active") and member.get("source_role") in source.ROLES:
        role_name = member["source_role"]
        suggested = list(RANKS)[1 + source.ROLES.index(role_name)]
    result = {key: claim[key] for key in ("claim_id", "version", "nick", "server_id", "server", "status")}
    result["suggested_role"] = suggested
    if role_name is not None:
        result["source_role"] = role_name
    result["manual_admission_required"] = manual_enabled and claim["email"] not in manual_emails
    return result


def _masked_email(email):
    local, separator, domain_name = email.partition("@")
    if not separator or not local or not domain_name:
        return "—"
    def mask(part):
        return part[0] + "***" + (part[-1] if len(part)>2 else "") if part else "***"
    host, _, suffix = domain_name.rpartition(".")
    return mask(local) + "@" + mask(host or domain_name) + ("." + suffix if host and suffix else "")


def read_claims(auth, access, database, payload):
    server = payload.get("server_id")
    token = payload.get("claim_id")
    if server is not None and server not in SERVERS:
        raise ValueError("Укажите точный сервер")
    if token is not None:
        claim_token(token)
    offset, limit = payload.get("offset", 0), payload.get("limit", 20)
    if type(offset) is not int or not 0 <= offset <= 100000 or type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError("Некорректная страница заявок")
    claims = current_pending(auth)
    all_claims = claims
    if server is not None:
        claims = [claim for claim in claims if claim["server_id"] == server]
    if token is not None:
        claims = [claim for claim in claims if claim["claim_id"] == token]
        if len(claims) != 1:
            raise StaleClaim("Заявка изменилась или уже обработана")
        offset = 0
    with database.reader() as connection:
        members = state_read(connection)["members"]
    mode, enabled, emails = _manual_access(access)
    total = len(claims)
    public = [_public_claim(claim, members, enabled, emails) for claim in claims[offset:offset+limit]]
    # This additional distinction is for an explicit, fresh owner detail
    # read only, never list responses or proactive outbox notifications.
    if token is not None:
        selected = claims[0]
        public[0]["masked_email"] = _masked_email(selected["email"])
        public[0]["duplicate_pending"] = any(other["claim_id"] != token and
            other["server_id"] == selected["server_id"] and
            other["nick"].casefold() == selected["nick"].casefold() for other in all_claims)
    return {
        "claims": public,
        "allowed_roles": dict(RANKS), "admission_mode": mode, "can_admit_manually": enabled,
        "total": total, "offset": offset, "next_offset": offset + limit if offset + limit < total else None,
    }


def decide_claim(auth, access, payload):
    token = claim_token(payload.get("claim_id"))
    if payload.get("version") != token:
        raise StaleClaim("Версия заявки изменилась")
    server = payload.get("server_id")
    decision = payload.get("decision")
    if server not in SERVERS or decision not in ("approve", "reject"):
        raise ValueError("Выберите точный сервер и действие")
    approve = decision == "approve"
    rank = payload.get("role") if payload.get("role") is not None else "default"
    admit = payload.get("admit", False)
    if type(admit) is not bool or (admit and not approve):
        raise ValueError("Ручной допуск требует явного подтверждения одобрения")
    if approve and rank not in RANKS:
        raise ValueError("Неизвестное звание")
    if admit and access.admission_mode() != "manual":
        raise StaleClaim("Источник допуска изменился; обновите заявку")
    auth.ensure_connected()
    with auth._require_session_factory()() as session:
        identity, version, account = pending_by_token(session, token, server)
        user_id, nick, email = identity.user_id, identity.nickname, account.email
        result = review(session, user_id, approve, rank, expected_version=token,
                        expected_nick=nick, expected_server=server)
    admitted = False
    warning = None
    if approve and admit:
        # The shared store rechecks policy under the mode lock just before any
        # manual whitelist change. A verified identity does not override Drive.
        try:
            admitted = access.admit(email) is True
            if not admitted:
                warning = "Ник подтверждён; ручной допуск не изменён"
        except Exception:
            warning = "Ник подтверждён; не удалось обновить ручной допуск"
    response = {"claim_id": token, "status": result["status"], "nick": nick,
                "server_id": server, "admitted_manually": admitted}
    if approve:
        response["role"] = rank
    if warning:
        response["admission_warning"] = warning
    return response


def materialize(database, claims, owner_links, now):
    """Deduplicate one notice per current claim version and linked owner."""
    if not owner_links or not claims:
        return 0
    count = 0
    with database.transaction() as connection:
        for candidate in owner_links:
            link = connection.execute(
                "SELECT * FROM staff_tg_links WHERE telegram_id=? AND user_id=? AND notifications_enabled=1",
                (candidate["telegram_id"], candidate["user_id"]),
            ).fetchone()
            if link is None:
                continue
            for claim in claims:
                token = claim["claim_id"]
                event = EVENT_PREFIX + token
                payload = {"action": "identity_claim", "event_id": event, "claim_id": token,
                           "version": token, "nick": claim["nick"], "server_id": claim["server_id"],
                           "server": claim["server"], "kind": "Новая заявка регистрации",
                           "description": "Проверьте игровой ник и выберите решение.", "source": "site"}
                # Re-enable an undelivered cancelled notice when the same
                # owner opts back in; a delivered claim is never sent twice.
                count += connection.execute(
                    """INSERT INTO staff_tg_outbox(event_id,member_id,telegram_id,user_id,payload,available_at)
                    VALUES(?,?,?,?,?,?) ON CONFLICT(event_id,telegram_id,user_id) DO UPDATE SET
                    cancelled_at=NULL,available_at=excluded.available_at,lease_token=NULL,lease_until=NULL
                    WHERE staff_tg_outbox.cancelled_at IS NOT NULL AND staff_tg_outbox.delivered_at IS NULL""",
                    (event, "identity:" + token, link["telegram_id"], link["user_id"],
                     json.dumps(payload, ensure_ascii=False), quiet_until(link, now)),
                ).rowcount
    return count


def notice_valid(row, claims, owners):
    if claims is None or owners is None:
        # Temporary auth DB outage is not evidence that a notice was revoked.
        return None
    token = str(row["event_id"])[len(EVENT_PREFIX):]
    claim = claims.get(token)
    if not claim or not any(link["telegram_id"] == row["telegram_id"] and link["user_id"] == row["user_id"] for link in owners):
        return False
    try:
        payload = json.loads(row["payload"])
        return payload["claim_id"] == token and payload["version"] == token and payload["nick"] == claim["nick"] and payload["server_id"] == claim["server_id"]
    except (ValueError, KeyError, TypeError):
        return False
