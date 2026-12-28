import { useEffect, useRef, useState } from "react";
import { apiPath } from "../../config/runtime";
import { AUTH_RECHECK_EVENT, buildRequestHeaders } from "../../services/api/client";
import "./staff-telegram.css";

type LinkStatus = {
  linked: boolean;
  // Older fixtures/servers did not expose readiness. Only an explicit false
  // blocks enrollment; the server always enforces the real gate.
  available?: boolean;
  notifications_enabled?: boolean;
  linked_at?: number | null;
  zone?: string;
  quiet_start?: string;
  quiet_end?: string;
  bot_username?: string | null;
};
type Challenge = { code: string; expires_at: number; bot_username?: string | null };

const endpoint = "/personnel/telegram/link/";

class LinkRequestError extends Error {}
function statusError(code: number) {
  if (code === 401) return "Войдите на сайт снова, чтобы подключить Telegram.";
  if (code === 403) return "Привязка недоступна для этого аккаунта.";
  if (code === 409) return "Привязка изменилась. Проверьте текущий статус.";
  if (code === 429) return "Слишком много попыток. Подождите и повторите.";
  if (code === 503) return "Подключение к Telegram пока недоступно.";
  return "Не удалось выполнить запрос. Повторите немного позже.";
}

// Link challenges are credentials. Do not use the normal API request helper,
// which records request/response previews for diagnostics.
async function linkRequest<T>(action: "start" | "status" | "revoke", signal: AbortSignal,registrationServer?:"hitech"|"hitech-mobile"): Promise<T> {
  const post = action !== "status";
  const response = await fetch(apiPath(endpoint + action), {
    method: post ? "POST" : "GET",
    credentials: "include",
    cache: "no-store",
    // The registration screen is outside the workspace/server gate. The fresh
    // authenticated user's explicitly selected supported server is scoped only
    // to this self-link request; backend independently verifies actual rights.
    headers: registrationServer?{"X-Server-Id":registrationServer,...(post?{"Content-Type":"application/json"}:{})}:buildRequestHeaders(post ? { "Content-Type": "application/json" } : undefined),
    signal,
    ...(post
      ? { body: action === "start" ? JSON.stringify({ notifications_enabled: true }) : "{}" }
      : {}),
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    // Never echo arbitrary backend response text; a malformed server could
    // accidentally include a challenge or Telegram/account identifiers.
    throw new LinkRequestError(statusError(response.status));
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
function validStatus(value: LinkStatus) {
  if (!value || typeof value.linked !== "boolean") {
    throw new LinkRequestError("Сервис не подтвердил статус привязки.");
  }
  return value;
}
function botLink(value: string | null | undefined) {
  const handle = (value || "").trim().replace(/^@/, "");
  return /^[a-zA-Z0-9_]{5,32}$/.test(handle) ? `https://t.me/${handle}` : null;
}
function remaining(expiresAt: number, now: number) {
  return Math.max(0, Math.ceil((expiresAt * 1000 - now) / 1000));
}
function duration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function StaffTelegramLink({registrationServer,registrationBotUsername}:{registrationServer?:"hitech"|"hitech-mobile";registrationBotUsername?:string|null}={}) {
  const [expanded, setExpanded] = useState(!!registrationServer);
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [now, setNow] = useState(Date.now);
  const active = useRef<AbortController | null>(null);
  const pending = useRef(false);

  function begin() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    pending.current = true;
    setBusy(true);
    setError("");
    return controller;
  }
  function finish(controller: AbortController) {
    if (!controller.signal.aborted && active.current === controller) {
      pending.current = false;
      setBusy(false);
    }
  }
  function report(error: unknown, fallback: string) {
    // All service errors above are deliberately selected local messages. A network
    // exception can contain details from the browser, so do not print it.
    setError(error instanceof LinkRequestError ? error.message : fallback);
  }
  async function refresh(silent = false) {
    if (pending.current) return;
    if (silent) {
      const controller = new AbortController();
      active.current = controller;
      pending.current = true;
      try {
        const next = validStatus(await linkRequest<LinkStatus>("status", controller.signal,registrationServer));
        if (controller.signal.aborted) return;
        setStatus(next);
        if (next.available === false) setChallenge(null);
        if (next.linked) {
          setChallenge(null);
          setNotice("Telegram подключён.");
        }
      } catch {
        // A failed passive status check must not remove a still-valid challenge.
      } finally {
        if (active.current === controller && !controller.signal.aborted) pending.current = false;
      }
      return;
    }
    const controller = begin();
    try {
      const next = validStatus(await linkRequest<LinkStatus>("status", controller.signal,registrationServer));
      if (controller.signal.aborted) return;
      setStatus(next);
      if (next.linked || next.available === false) setChallenge(null);
    } catch (e) {
      if (!controller.signal.aborted) report(e, "Не удалось проверить статус привязки.");
    } finally {
      finish(controller);
    }
  }
  useEffect(() => {
    if (expanded) void refresh();
    return () => {
      active.current?.abort();
      pending.current = false;
    };
    // Only opening the panel starts a read-only status check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  useEffect(() => {
    if (!expanded || !challenge) return;
    const timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (remaining(challenge.expires_at, timestamp) <= 0) {
        setChallenge(null);
        setNotice("Срок действия кода истёк. Получите новый код.");
      }
    }, 1000);
    const poll = window.setInterval(() => void refresh(true), 5000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
    // The pending ref serializes automatic and manual status checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, challenge]);

  function toggle() {
    if (expanded) {
      active.current?.abort();
      pending.current = false;
      setChallenge(null);
      setStatus(null);
      setNotice("");
      setError("");
      setBusy(false);
      setRevokeConfirm(false);
    }
    setExpanded(!expanded);
  }
  async function start() {
    if (pending.current || !status || status.linked || status.available === false) return;
    const controller = begin();
    setNotice("");
    setChallenge(null);
    try {
      const next = await linkRequest<Challenge>("start", controller.signal,registrationServer);
      if (controller.signal.aborted) return;
      if (!next || typeof next.code !== "string" || !next.code.trim() ||
          typeof next.expires_at !== "number" || !Number.isFinite(next.expires_at) || next.expires_at * 1000 <= Date.now()) {
        setError("Сервис не выдал действующий код. Повторите запрос.");
        return;
      }
      setNow(Date.now());
      setChallenge(next);
    } catch (e) {
      if (!controller.signal.aborted) report(e, "Не удалось создать код привязки.");
    } finally {
      finish(controller);
    }
  }
  async function revoke() {
    if (pending.current || !status?.linked || !revokeConfirm) return;
    const controller = begin();
    setNotice("");
    setChallenge(null);
    try {
      await linkRequest<unknown>("revoke", controller.signal,registrationServer);
      if (controller.signal.aborted) return;
      // Do not infer completion from an unverified response; fetch own current state.
      const next = validStatus(await linkRequest<LinkStatus>("status", controller.signal,registrationServer));
      if (controller.signal.aborted) return;
      setStatus(next);
      setRevokeConfirm(false);
      if (!next.linked) setNotice("Привязка Telegram отключена.");
      else setError("Сервис не подтвердил отключение. Проверьте статус.");
    } catch (e) {
      if (!controller.signal.aborted) report(e, "Не удалось отключить Telegram.");
    } finally {
      finish(controller);
    }
  }

  const seconds = challenge ? remaining(challenge.expires_at, now) : 0;
  const officialBot = botLink(challenge?.bot_username || status?.bot_username || registrationBotUsername);
  const deepLink=registrationServer&&officialBot&&challenge&&seconds>0&&/^[A-Za-z0-9_-]{20,59}$/.test(challenge.code)?officialBot+'?start=link_'+encodeURIComponent(challenge.code):null;
  return (
    <section className="st-telegram" aria-label="Подключение Telegram">
      <button className="st-telegram-toggle" type="button" aria-expanded={expanded} onClick={toggle}>
        <span className="st-telegram-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M3.3 10.6 20.5 4c.55-.2 1.02.23.9.8l-3.1 15.1c-.1.58-.7.83-1.18.47l-4.9-3.6-2.3 2.2c-.24.23-.63.1-.68-.25l-.65-4.8 9.1-7.5-11.2 6.1-3.2-1c-.63-.2-.63-.68 0-.9Z" fill="currentColor"/>
          </svg>
        </span>
        <span className="st-telegram-title"><strong>Telegram</strong><small>Личный аккаунт и уведомления</small></span>
        {status?.linked && <span className="st-telegram-state">Подключён</span>}
        <span className="st-telegram-chevron" aria-hidden="true">{expanded ? "⌃" : "⌄"}</span>
      </button>
      {expanded && <div className="st-telegram-body">
        {error && <p className="st-error" role="alert">{error}</p>}
        {notice && <p className="st-notice" role="status">{notice}</p>}
        {busy && !status && <p role="status">Проверяем подключение…</p>}
        {!status && !busy && <button type="button" onClick={() => void refresh()}>Проверить статус</button>}
        {status?.available === false && <p className="st-telegram-unavailable" role="status">
          <strong>Telegram пока не подключён на сайте</strong><br/>
          <small>Новые привязки станут доступны после настройки интеграции администратором.</small>
        </p>}
        {status && !status.linked && !challenge && <>
          <p>Подключите свой Telegram к текущему аккаунту сайта, чтобы получать служебные уведомления. Ник и права остаются привязаны к вашему аккаунту сайта.</p>
          <div className="st-telegram-actions">
            <button type="button" className="st-primary" disabled={busy || status.available === false} onClick={() => void start()}>
              {busy ? "Подождите…" : "Получить код подключения"}
            </button>
            <button type="button" disabled={busy} onClick={() => void refresh()}>Проверить статус</button>
          </div>
        </>}
        {status && !status.linked && status.available !== false && challenge && seconds > 0 && <>
          {deepLink&&<a className="telegram-registration-return" href={deepLink} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Подключить в Telegram</a>}
          <p>{deepLink?"Если кнопка не открыла бота, вручную отправьте команду в ":"Откройте "}{officialBot
            ? <a href={officialBot} target="_blank" rel="noopener noreferrer">личный чат рабочего бота</a>
            : "личный чат рабочего Telegram-бота CubixWorld"}{deepLink?":":" и отправьте ему команду:"}</p>
          <div className="st-telegram-code">
            <code>/link {challenge.code}</code>
            <small>Действует ещё {duration(seconds)}</small>
          </div>
          <small className="st-telegram-security">Не отправляйте этот одноразовый код в общий чат или другим людям. После привязки код перестанет действовать.</small>
          <div className="st-telegram-actions">
            <button type="button" disabled={busy} className="st-primary" onClick={() => void refresh()}>Я отправил команду</button>
          </div>
        </>}
        {status?.linked && <>
          <p className="st-telegram-linked"><strong>Ваш Telegram подключён</strong><br/>
            <small>{status.notifications_enabled ? "Служебные уведомления включены." : "Служебные уведомления отключены."}</small>
          </p>
          {registrationServer?(officialBot?<a className="telegram-registration-return" href={officialBot} rel="noopener noreferrer" target="_blank">Вернуться в Telegram-бот</a>:<p>Вернитесь в личный чат рабочего Telegram-бота.</p>):revokeConfirm ? <div className="st-telegram-confirm">
            <p>Отключить Telegram от вашего аккаунта? Служебные уведомления больше не будут приходить через эту привязку.</p>
            <div className="st-telegram-actions">
              <button type="button" disabled={busy} className="st-telegram-danger" onClick={() => void revoke()}>Да, отключить</button>
              <button type="button" disabled={busy} onClick={() => setRevokeConfirm(false)}>Отмена</button>
            </div>
          </div> : <div className="st-telegram-actions">
            <button className="st-telegram-danger" type="button" disabled={busy} onClick={() => setRevokeConfirm(true)}>Отключить Telegram</button>
            <button type="button" disabled={busy} onClick={() => void refresh()}>Проверить статус</button>
          </div>}
        </>}
      </div>}
    </section>
  );
}
export default StaffTelegramLink;
