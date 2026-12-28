import { useEffect, useState, type ReactNode } from "react";
import {
  type AdmissionMode, type AdmissionPolicy, type AdmissionPreview, type GoogleAdmissionStatus,
  admissionModeLabels, dateLabel, epochMs, freshGoogleProof, previewGoogleAdmission,
  readAdmissionPolicy, safeAdmissionMessage, switchAdmissionPolicy,
} from "./admissionPolicyModel";
import "./admission-policy.css";

const statusNames: Record<GoogleAdmissionStatus["status"], string> = {
  unconfigured: "Не настроено",
  unchecked: "Список ещё не проверен",
  valid: "Полный список проверен",
  expired: "Проверка устарела",
  error: "Не удалось получить полный список",
};
function GoogleStatus({ google, now, preview = false }: { google: GoogleAdmissionStatus; now: number; preview?: boolean }) {
  const expired = google.status === "valid" && (epochMs(google.expires_at) ?? 0) <= now;
  const valid = google.valid && google.configured && google.status === "valid" && !expired;
  return (
    <div className="admission-google-status">
      <div className="admission-status-heading">
        <strong>{preview ? "Предпросмотр списка Google" : "Состояние проверки Google"}</strong>
        <span className={`admission-badge ${valid ? "admission-ok" : "admission-warning"}`}>{expired ? statusNames.expired : statusNames[google.status] || "Нет проверки"}</span>
      </div>
      <dl className="admission-metrics">
        <div><dt>Допущенных аккаунтов</dt><dd>{google.allowed_count ?? "—"}</dd></div>
        <div><dt>Игнорируемых записей</dt><dd>{google.ignored_count ?? "—"}</dd></div>
        <div><dt>Проверено</dt><dd>{dateLabel(google.checked_at)}</dd></div>
        <div><dt>Действует до</dt><dd>{dateLabel(google.expires_at)}</dd></div>
      </dl>
      {google.message && <p className="admission-muted">{safeAdmissionMessage(google.message)}</p>}
      {preview && <small>Предпросмотр ничего не меняет. Список состоит только из проверенных допусков к настроенной таблице.</small>}
    </div>
  );
}

function OwnerAdmissionPolicyPanel({ manualContent, onManualRefresh }: { manualContent: ReactNode; onManualRefresh?: () => Promise<void> | void }) {
  const [policy, setPolicy] = useState<AdmissionPolicy | null>(null);
  const [selected, setSelected] = useState<AdmissionMode>("manual");
  const [review, setReview] = useState<AdmissionPreview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState<"load" | "preview" | "save" | null>("load");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  function accept(next: AdmissionPolicy) {
    setPolicy(next); setSelected(next.mode); setReview(null); setAcknowledged(false); setNow(Date.now());
  }
  async function load() {
    setBusy("load"); setError(""); setMessage(""); setReview(null); setAcknowledged(false);
    try { accept(await readAdmissionPolicy()); }
    catch (err) { setError(safeAdmissionMessage(err instanceof Error ? err.message : String(err))); }
    finally { setBusy(null); }
  }
  useEffect(() => { void load(); }, []);
  // Expiry is enforced by the server too; do not keep the button enabled on
  // screen once the proof has expired.
  useEffect(() => {
    const expires = epochMs((review?.google || policy?.google)?.expires_at ?? null);
    if (!expires || expires <= Date.now()) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(expires - Date.now() + 10, 2147483647));
    return () => window.clearTimeout(timer);
  }, [review, policy, now]);
  function choose(mode: AdmissionMode) {
    setSelected(mode); setReview(null); setAcknowledged(false); setMessage(""); setError("");
  }
  async function checkGoogle() {
    if (!policy?.google.configured || busy) return;
    setBusy("preview"); setReview(null); setAcknowledged(false); setError(""); setMessage("");
    try {
      const result = await previewGoogleAdmission();
      setNow(Date.now());
      if (policy.mode === "google_sheet") {
        // Refresh in the already-active Google mode applies the current ACL.
        // This is not a candidate preview and cannot require a second PUT.
        accept(result);
        if (result.google.valid && result.google.status === "valid") setMessage("Список Google обновлён. Допуск проверяется по актуальным данным.");
        else setError("Не удалось получить полный список. Защищённый доступ временно закрыт, кроме владельца.");
      } else {
        setReview(result);
        if (!freshGoogleProof(result, Date.now())) setError("Полный список не подтверждён. Включение доступа Google недоступно.");
      }
    } catch (err) {
      setError(safeAdmissionMessage(err instanceof Error ? err.message : String(err)));
      if (policy.mode === "google_sheet") {
        // Re-read actual fail-closed state; never retry the sync/write automatically.
        try { accept(await readAdmissionPolicy()); } catch { /* keep last known status, show failure */ }
      }
    }
    finally { setBusy(null); }
  }
  async function save() {
    if (!policy || busy || !acknowledged || selected === policy.mode) return;
    if (selected === "google_sheet" && !freshGoogleProof(review, Date.now())) {
      setError("Проверка устарела. Получите актуальный список Google."); return;
    }
    const next = selected;
    setBusy("save"); setError(""); setMessage("");
    try {
      const result = await switchAdmissionPolicy(next, next === "google_sheet" ? review?.preview_hash || undefined : undefined);
      accept(result);
      setMessage(next === "google_sheet" ? "Допуск Google сохранён." : "Ручной допуск восстановлен. Список не менялся.");
      if (next === "manual") void onManualRefresh?.();
    } catch (err) {
      // Never replay a failed write or stale preview. A new check is necessary.
      setReview(null);setAcknowledged(false);setError(safeAdmissionMessage(err instanceof Error ? err.message : String(err)));
    } finally { setBusy(null); }
  }
  if (!policy) return (
    <section className="admission-policy">
      <p role={error ? "alert" : "status"}>{error || "Загрузка источника допуска…"}</p>
      <button type="button" className="secondary-button" disabled={!!busy} onClick={() => void load()}>Повторить</button>
    </section>
  );
  const googleReady = freshGoogleProof(review, now);
  const canSave = acknowledged && !busy && selected !== policy.mode && (selected === "manual" || googleReady);
  return (
    <div className="admission-policy" aria-busy={!!busy}>
      <div className="admission-current">
        <div><small>Действующий источник допуска</small><strong>{admissionModeLabels[policy.mode]}</strong></div>
        <button type="button" className="secondary-button" disabled={!!busy} onClick={() => void load()}>↻ Обновить</button>
      </div>
      <p className="admission-muted">Вход через Google подтверждает личность. Доступ к данным сайта проверяется отдельно по выбранному источнику допуска. Владелец сохраняет доступ для восстановления настроек.</p>
      <fieldset className="admission-options" disabled={!!busy}>
        <legend>Источник допуска</legend>
        {(["manual", "google_sheet"] as const).map((mode) => (
          <label key={mode} className={`admission-option ${selected === mode ? "is-selected" : ""}`}>
            <input type="radio" name="admission-mode" value={mode} checked={selected === mode} onChange={() => choose(mode)} />
            <span><strong>{admissionModeLabels[mode]}</strong>
              <small>{mode === "manual" ? "Прежний whitelist сайта и его настройки." : "Проверка доступа к единственной настроенной таблице состава в Google Drive."}</small>
            </span>
            {policy.mode === mode && <span className="admission-badge admission-ok">Активен</span>}
          </label>
        ))}
      </fieldset>
      {selected === "google_sheet" ? (
        <section className="admission-panel">
          {(policy.mode === "google_sheet" || !review) && <GoogleStatus google={policy.google} now={now} />}
          {policy.mode === "google_sheet" && (!policy.google.valid || policy.google.status !== "valid" || (epochMs(policy.google.expires_at) ?? 0) <= now) &&
            <p className="admission-warning-text">Актуальный полный список отсутствует: защищённый доступ ограничен до успешной проверки.</p>}
          <p>Проверка только читает список доступа к таблице состава. Права Google Drive, содержимое таблицы и ручной whitelist не изменяются.</p>
          {policy.mode === "google_sheet" && <p className="admission-warning-text">Обновление действует сразу. Если полный список получить не удастся, защищённый доступ временно закрывается всем, кроме владельца.</p>}
          <button type="button" className="secondary-button" disabled={!!busy || !policy.google.configured} onClick={() => void checkGoogle()}>
            {busy === "preview" ? "Проверка…" : policy.mode === "google_sheet" ? "Обновить список Google" : "Проверить список Google"}
          </button>
          {!policy.google.configured && <p className="admission-warning-text">Сначала настройте подключение Google для таблицы состава. Сейчас этот режим нельзя включить или обновить.</p>}
          {policy.mode === "manual" && (
            <>
              {review && <GoogleStatus google={review.google} now={now} preview />}
              {review && !googleReady && <p className="admission-warning-text">Нет действительного полного списка. Режим не может быть применён.</p>}
              {googleReady && review?.google.allowed_count === 0 && <p className="admission-warning-text">Проверенный список пуст. После включения доступ к данным сохранится только у владельца.</p>}
              {googleReady && (
                <label className="admission-confirm"><input type="checkbox" checked={acknowledged} disabled={!!busy} onChange={(e) => setAcknowledged(e.target.checked)} />
                  <span>Подтверждаю: доступ к данным получат только аккаунты из проверенного списка Google. Владелец сохранит доступ.</span>
                </label>
              )}
              <button type="button" className="primary-button" disabled={!canSave} onClick={() => void save()}>Включить допуск Google</button>
            </>
          )}
        </section>
      ) : (
        <>
          {policy.mode === "manual" ? <div className="admission-manual-existing">{manualContent}</div> : (
            <div className="admission-panel">
              <strong>Ручной список · {policy.manual.whitelist_count}</strong>
              <p>{policy.manual.whitelist_enabled ? "Whitelist включён: действуют прежние правила ручного допуска." : "Whitelist выключен: восстановится прежний открытый режим допуска."}</p>
              <p className="admission-warning-text">Возврат к ручному режиму отключит проверку доступа к таблице Google. Сохранённый ручной список останется без изменений.</p>
              <label className="admission-confirm"><input type="checkbox" checked={acknowledged} disabled={!!busy} onChange={(e) => setAcknowledged(e.target.checked)} /><span>Подтверждаю возврат к прежним правилам допуска.</span></label>
              <button type="button" className="primary-button" disabled={!canSave} onClick={() => void save()}>Включить ручной допуск</button>
            </div>
          )}
        </>
      )}
      {busy && <p role="status">{busy === "save" ? "Сохранение…" : "Проверка…"}</p>}
      {error && <p className="admission-warning-text" role="alert">{error}</p>}
      {message && <p className="admission-success-text" role="status">{message}</p>}
    </div>
  );
}

/** Mode controls and the private manual email list are only mounted for the owner. */
export function AdmissionPolicyPanel({ isOwner, manualContent, onManualRefresh }: { isOwner: boolean; manualContent: ReactNode; onManualRefresh?: () => Promise<void> | void }) {
  if (!isOwner) return <p className="inline-hint">Управление источником допуска и белым списком доступно только владельцу сайта.</p>;
  return <OwnerAdmissionPolicyPanel manualContent={manualContent} onManualRefresh={onManualRefresh} />;
}
