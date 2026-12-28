import { useEffect, useState } from "react";
import type { AuthUser, UserRole } from "../types";
import { updateUserRole } from "../services/api/auth";
import { ranks } from "./ranks";
import { AccountPermissionMatrix } from "./AccountPermissionMatrix";
import {
  type AccessDraft, type AccessMode, type AccessPreview, type AccessView, type Override,
  copyDraft, equalDraft, getAccountAccess, modeDescription, modeLabels, payloadFor,
  permissionName, previewAccountAccess, rankName, saveAccountAccess, serverIds, serverName, withOverride,
} from "./accountAccessModel";

const serverStatus: Record<string, string> = {
  legacy: "Старый режим", auto: "Из состава", manual: "Ручной режим",
  matched: "Найден в составе", verified: "Подтверждён", missing: "Не найден",
  unmatched: "Не найден", unlinked: "Нет привязки", pending: "Ожидает проверки",
  unresolved: "Нет однозначной привязки", conflict: "Конфликт привязки", invalid: "Некорректная конфигурация",
};
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

function AccessDifferences({ view, preview, draft, busy, onSave }: {
  view: AccessView; preview: AccessPreview; draft: AccessDraft; busy: boolean; onSave: () => void;
}) {
  const ids = [...new Set([...serverIds(view), ...Object.keys(preview.added), ...Object.keys(preview.removed)])];
  const [closureAcknowledged, setClosureAcknowledged] = useState(false);
  const closesAccess = preview.whitelist_before === true && preview.whitelist_after === false;
  return (
    <section className="ac-surface ac-preview" aria-label="Предпросмотр доступа">
      <h4>До и после</h4>
      <p>Режим: <b>{modeLabels[view.mode]}</b> → <b>{modeLabels[draft.mode]}</b>. Пока ничего не сохранено.</p>
      {typeof preview.whitelist_before === "boolean" && typeof preview.whitelist_after === "boolean" && (
        <div className={closesAccess ? "ac-whitelist-warning" : "ac-info"}>
          <strong>Допуск через whitelist</strong>
          <p>{preview.whitelist_before ? "Вход разрешён" : "Вход закрыт"} → {preview.whitelist_after ? "Вход разрешён" : "Вход закрыт"}</p>
          {closesAccess ? <><p>После сохранения аккаунт не сможет войти на сайт. Новый режим не наследует обход whitelist старой роли. Белый список не изменяется автоматически.</p>
            <label className="ac-check"><input type="checkbox" checked={closureAcknowledged} onChange={(e) => setClosureAcknowledged(e.target.checked)} /> Я понимаю, что вход аккаунта будет закрыт</label></> :
            <small>Белый список остаётся независимым от ролей и исключений.</small>}
        </div>
      )}
      {ids.map((id) => {
        const added = preview.added[id] || [], removed = preview.removed[id] || [];
        const before = preview.before[id], after = preview.after[id];
        return (
          <article className="ac-difference-server" key={id}>
            <strong>{serverName(view, id)}</strong>
            {before?.role && after?.role && <small>{rankName(before.role)} → {rankName(after.role)}</small>}
            <div className="ac-difference-counts"><span className="ac-allow">+{added.length} разрешений</span><span className="ac-deny">−{removed.length} разрешений</span></div>
            {added.length > 0 && <ul aria-label="Добавлены">{added.map((key) => <li className="ac-allow" key={key}>+ {permissionName(view, key)}</li>)}</ul>}
            {removed.length > 0 && <ul aria-label="Убраны">{removed.map((key) => <li className="ac-deny" key={key}>− {permissionName(view, key)}</li>)}</ul>}
            {!added.length && !removed.length && <small>Действующие права не меняются.</small>}
          </article>
        );
      })}
      <button type="button" className="primary-button ac-confirm" disabled={busy || !preview.preview_hash || (closesAccess && !closureAcknowledged)} onClick={onSave}>
        Подтвердить и сохранить
      </button>
    </section>
  );
}

export function AccountAccessEditor({ user, blocked, onSaved }: {
  user: AuthUser; blocked: boolean; onSaved?: () => Promise<void> | void;
}) {
  const [view, setView] = useState<AccessView | null>(null);
  const [draft, setDraft] = useState<AccessDraft | null>(null);
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState<AccessPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [legacyRole, setLegacyRole] = useState<UserRole>(user.role);
  const [legacyConfirm, setLegacyConfirm] = useState(false);
  function acceptView(next: AccessView) {
    setView(next); setDraft(copyDraft(next)); setPreview(null); setEditing(false);
    setLegacyRole(user.role); setLegacyConfirm(false);
    setSelected((old) => old === "global" || serverIds(next).includes(old) ? old : serverIds(next)[0] || "global");
  }
  async function load() {
    setBusy(true);setMessage("");
    try { acceptView(await getAccountAccess(user.id)); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [user.id, user.role, user.identity?.status]);
  const change = (next: AccessDraft) => { setDraft(next); setPreview(null); setLegacyConfirm(false); setMessage(""); };
  const cancel = () => {
    if (view) setDraft(copyDraft(view));
    setEditing(false);setPreview(null);setLegacyRole(user.role);setLegacyConfirm(false);setMessage("");
  };
  async function startPreview() {
    if (!draft || busy) return;
    setBusy(true);setMessage("");setPreview(null);
    try { setPreview(await previewAccountAccess(user.id, payloadFor(draft))); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  async function confirmSave() {
    if (!draft || !preview?.preview_hash || busy) return;
    setBusy(true);setMessage("");
    try {
      acceptView(await saveAccountAccess(user.id, payloadFor(draft), preview.preview_hash));
      setMessage("Доступ сохранён. Новые права действуют со следующего запроса.");
      await onSaved?.();
    } catch (error) {
      // A stale/failed proof must be obtained again, never replay a write automatically.
      setPreview(null);setMessage(errorText(error));
    } finally { setBusy(false); }
  }
  async function confirmLegacy() {
    if (!legacyConfirm || busy || view?.mode !== "legacy" || draft?.mode !== "legacy" || legacyRole === user.role) return;
    setBusy(true);setMessage("");
    try {
      await updateUserRole(user.id, legacyRole);
      const next = await getAccountAccess(user.id);
      acceptView(next);
      setMessage("Старое звание сохранено.");
      await onSaved?.();
    } catch (error) { setLegacyConfirm(false);setMessage(errorText(error)); }
    finally { setBusy(false); }
  }
  if (!view || !draft) return <div className="ac-surface"><p role={message ? "alert" : "status"}>{message || "Загрузка действующего доступа…"}</p><button disabled={busy} type="button" className="secondary-button" onClick={() => void load()}>Повторить</button></div>;

  const ids = serverIds(view);
  const dirty = !equalDraft(copyDraft(view), draft);
  const optedIn = draft.mode !== "legacy";
  const values = selected === "global" ? draft.global.overrides : draft.servers[selected]?.overrides || {};
  const updateOverride = (key: string, value: "" | Override) => {
    const next = withOverride(values, key, value);
    if (selected === "global") change({ ...draft, global: { overrides: next } });
    else change({ ...draft, servers: { ...draft.servers, [selected]: { role: draft.servers[selected]?.role || "default", overrides: next } } });
  };
  const isLegacyRoleEditing = editing && draft.mode === "legacy" && view.mode === "legacy";
  return (
    <div className="ac-access-editor" aria-busy={busy}>
      <section className="ac-surface ac-mode-panel">
        <div className="ac-mode-head">
          <div><small>Действующий режим</small><strong>{modeLabels[view.mode]}</strong></div>
          {!editing && !blocked && <button type="button" className="primary-button" disabled={busy} onClick={() => setEditing(true)}>Редактировать доступ</button>}
        </div>
        <p>{modeDescription[view.mode]}</p>
        {typeof view.whitelist_allowed === "boolean" && <span className={`ac-tag ${view.whitelist_allowed ? "ac-allow" : "ac-deny"}`}>{view.whitelist_allowed ? "Вход через whitelist разрешён" : "Вход через whitelist закрыт"}</span>}
        {blocked && <p className="ac-info">Сначала подтвердите игровой ник.</p>}
        {editing && (
          <label className="ac-mode-select">
            <span>Новый режим доступа</span>
            <select aria-label="Новый режим доступа" value={draft.mode} disabled={busy} onChange={(e) => change({ ...draft, mode: e.target.value as AccessMode })}>
              {Object.entries(modeLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <small>{modeDescription[draft.mode]}</small>
          </label>
        )}
        {editing && draft.mode !== view.mode && (
          <p className="ac-info">{draft.mode === "legacy"
            ? "Возврат к старому режиму отключит индивидуальные исключения. Проверьте последствия в предпросмотре."
            : "Переход выполняется только после подтверждения. Общие и критические права проверяются отдельно: они не наследуются автоматически."}</p>
        )}
      </section>
      {isLegacyRoleEditing && (
        <section className="ac-surface ac-legacy">
          <h4>Звание в старом режиме</h4>
          <p>Это прежняя общая роль аккаунта, не разделённая по серверам.</p>
          <label><span>Выбранное звание</span><select aria-label="Старое звание" value={legacyRole} disabled={busy} onChange={(e) => {setLegacyRole(e.target.value as UserRole);setLegacyConfirm(false);}}>
            {Object.entries(ranks).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {!legacyConfirm ? (
            <button type="button" className="secondary-button" disabled={busy || legacyRole === user.role} onClick={() => setLegacyConfirm(true)}>Проверить смену старого звания</button>
          ) : (
            <div className="ac-preview">
              <p>{rankName(user.role)} → <b>{rankName(legacyRole)}</b>. Изменение относится ко всему аккаунту. Проверьте whitelist: смена старой роли может повлиять на допуск.</p>
              <button type="button" className="primary-button" disabled={busy} onClick={() => void confirmLegacy()}>Подтвердить старое звание</button>
            </div>
          )}
        </section>
      )}
      <div className="ac-scope-nav" role="group" aria-label="Область прав">
        {ids.map((id) => <button type="button" key={id} aria-pressed={selected === id} onClick={() => setSelected(id)}>{serverName(view,id)}</button>)}
        <button type="button" aria-pressed={selected === "global"} onClick={() => setSelected("global")}>Общие права</button>
      </div>
      <section className="ac-surface ac-scope-panel">
        {selected === "global" ? (
          <div><h4>Общие права сайта</h4><p>Действуют независимо от выбранного игрового сервера. Для нового режима задаются явно.</p></div>
        ) : (
          <>
            <div className="ac-server-summary">
              <div><h4>{serverName(view, selected)}</h4><small>{serverStatus[view.current[selected]?.status] || view.current[selected]?.status || "—"}</small></div>
              <div className="ac-effective-role"><small>Действующее звание</small><strong>{rankName(view.current[selected]?.role)}</strong></div>
              <span className="ac-tag">{view.current[selected]?.permissions.length || 0} прав</span>
            </div>
            {["unresolved", "conflict", "invalid"].includes(view.current[selected]?.status) && <p className="ac-info">Доступ ограничен до устранения проблемы с привязкой или конфигурацией. Проверьте состав и подтверждённый ник.</p>}
            {view.current[selected]?.roster && <p className="ac-roster-info">В составе: <b>{view.current[selected]?.roster?.nick}</b> · {rankName(view.current[selected]?.roster?.role)}{view.current[selected]?.roster?.source ? ` · ${view.current[selected]?.roster?.source}` : ""}</p>}
            {editing && draft.mode === "manual" && (
              <label className="ac-mode-select">
                <span>Базовое звание на сервере</span>
                <select aria-label="Базовое звание на сервере" value={draft.servers[selected]?.role || "default"} disabled={busy} onChange={(e) => change({ ...draft, servers: { ...draft.servers, [selected]: { role: e.target.value as UserRole, overrides: values } } })}>
                  {Object.entries(ranks).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            )}
            {editing && draft.mode === "auto" && <p className="ac-info">Базовое звание берётся из состава. Можно задать персональные исключения.</p>}
          </>
        )}
        <AccountPermissionMatrix key={selected} view={view} selected={selected} values={values} editable={editing && optedIn && !busy} onChange={updateOverride} />
      </section>
      {editing && (
        <div className="ac-edit-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Отменить</button>
          <button type="button" className="primary-button" disabled={!dirty || busy} onClick={() => void startPreview()}>Предпросмотр изменений</button>
        </div>
      )}
      {editing && preview && <AccessDifferences view={view} preview={preview} draft={draft} busy={busy} onSave={() => void confirmSave()} />}
      <div className="ac-bottom">
        <button type="button" className="secondary-button" disabled={busy} onClick={() => void load()}>{editing && dirty ? "Отменить и загрузить актуальные" : "Загрузить актуальные права"}</button>
        <span role="status">{busy ? "Обработка…" : message}</span>
      </div>
      {view.audit.length > 0 && <details className="ac-surface ac-audit"><summary>История изменений · {view.audit.length}</summary>{view.audit.map((event) => <div key={event.revision}><strong>{modeLabels[event.mode]}</strong><small>{event.at} · {event.by} · v{event.revision}</small></div>)}</details>}
    </div>
  );
}
