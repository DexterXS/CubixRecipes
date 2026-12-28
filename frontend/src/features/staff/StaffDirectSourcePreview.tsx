import { useEffect, useRef, useState } from "react";
import { apiPath } from "../../config/runtime";
import { AUTH_RECHECK_EVENT, buildRequestHeaders } from "../../services/api/client";
import "./staff-direct-source.css";

type DirectSourcePreview = {
  configured: boolean;
  direct_enabled: boolean;
  valid: boolean;
  member_count: number;
  log_count: number;
  servers: Record<string, number>;
};

function validate(value: unknown): DirectSourcePreview {
  if (!value || typeof value !== "object") throw new Error();
  const data = value as DirectSourcePreview;
  const count = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (typeof data.configured !== "boolean" ||
      typeof data.direct_enabled !== "boolean" ||
      typeof data.valid !== "boolean" ||
      (data.valid && !data.configured) ||
      !count(data.member_count) ||
      !count(data.log_count) ||
      !data.servers || typeof data.servers !== "object" || Array.isArray(data.servers) ||
      !Object.values(data.servers).every(count)) {
    throw new Error();
  }
  // Retain only the readiness status and aggregate counts, never arbitrary
  // backend response properties (including any error/debug payload).
  return {
    configured: data.configured, direct_enabled: data.direct_enabled, valid: data.valid,
    member_count: data.member_count, log_count: data.log_count,
    servers: Object.fromEntries(Object.entries(data.servers).filter(([server]) =>
      server === "HiTech" || server === "HiTech-Mobile")),
  };
}
class PreviewError extends Error {}
async function readDirectPreview(signal: AbortSignal) {
  // A read-only probe of potentially private data; do not send its response
  // to the common client diagnostics. No credentials enter the browser.
  const response = await fetch(apiPath("/personnel/telegram/source/preview"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: buildRequestHeaders({"Content-Type": "application/json"}),
    body: "{}",
    signal,
  });
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    throw new PreviewError(response.status === 403
      ? "Эта проверка доступна только владельцу сайта."
      : response.status === 401
        ? "Войдите на сайт снова, чтобы выполнить проверку."
        : "Не удалось выполнить проверку прямого чтения.");
  }
  return validate(await response.json());
}

const fmt = new Intl.NumberFormat("ru-RU");

export function StaffDirectSourcePreview({disabled = false}: {disabled?: boolean}) {
  const [result, setResult] = useState<DirectSourcePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function check() {
    if (busy || disabled || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const data = await readDirectPreview(controller.signal);
      if (!controller.signal.aborted) setResult(data);
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof PreviewError ? e.message : "Не удалось подтвердить результат проверки. Повторите немного позже.");
      }
    } finally {
      if (active.current === controller) active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="st-block st-direct-source" aria-label="Прямое чтение таблицы">
    <div className="st-section-head">
      <h2>Прямое чтение таблицы</h2>
      <span className="st-pill">Только проверка</span>
    </div>
    <p>Проверьте, может ли сайт напрямую читать состав и журнал Google Sheets. Проверка не меняет таблицу, текущие данные сайта и режим синхронизации.</p>
    <button className="st-primary" type="button" disabled={busy || disabled} onClick={() => void check()}>
      {busy ? "Проверяем прямое чтение…" : "Проверить прямое чтение таблицы"}
    </button>
    {busy && <p className="st-muted" role="status">Читаем и проверяем структуру источника, ничего не записывая.</p>}
    {error && <p className="st-error" role="alert">{error}</p>}
    {result && <div className="st-direct-result" role="status">
      <div className="st-direct-result-head">
        <strong>{result.valid ? "Прямое чтение проверено" : result.configured ? "Источник не прошёл проверку" : "Доступ к прямому чтению не настроен"}</strong>
        <span className="st-pill">{result.direct_enabled ? "Прямой режим включён" : "Прямой режим выключен"}</span>
      </div>
      {result.valid ? <>
        <dl className="st-direct-counts">
          <div><dt>Сотрудники</dt><dd>{fmt.format(result.member_count)}</dd></div>
          <div><dt>Записи журнала</dt><dd>{fmt.format(result.log_count)}</dd></div>
          {Object.entries(result.servers).map(([name, count]) => (
            <div key={name}><dt>{name === "HiTech-Mobile" ? "HiTech Mobile" : name}</dt><dd>{fmt.format(count)}</dd></div>
          ))}
        </dl>
        <small>Доступ и структура таблицы проверены. Режим работы от этой проверки не изменился.</small>
      </> : <p>
        {result.configured
          ? "Проверьте права чтения сервисного аккаунта и структуру листов. Прямой источник пока не считайте готовым."
          : "Для проверки администратор должен настроить отдельные серверные данные доступа только на чтение."}
      </p>}
    </div>}
  </section>;
}
export default StaffDirectSourcePreview;
