import { useEffect, useMemo, useState } from "react";
import * as api from "./api";
import type { BindingAccount, Data, Member } from "./api";
import type { Modal } from "./StaffDialog";
import { roleOptions } from "./model";
import "./staff-binding.css";

const normalizedEmail = (value: unknown) => String(value || "").trim().toLowerCase();
function conflict(data: Data, member: Member, email: string, local=false) {
  const nick = member.nick.trim().toLowerCase();
  const servers = local ? [member.server] : [member.server,...(member.binding_peers || [])];
  return email ? data.members.find(m =>
    m.id !== member.id && servers.includes(m.server) && m.nick.trim().toLowerCase() !== nick && normalizedEmail(m.email) === email
  ) : undefined;
}
export function bindingError(data: Data | null, value: Record<string, unknown>) {
  const member = data?.members.find(m => m.id === value.member_id);
  if (!data?.root || !member) return "Привязка доступна только владельцу сайта.";
  const email = normalizedEmail(value.email);
  if (member.binding_conflict && value.resolve_locally !== true)
    return "Проверьте конфликт и подтвердите изменение только выбранного досье.";
  const duplicate = conflict(data, member, email, value.resolve_locally === true);
  if (duplicate) return `Эта почта уже связана с ${duplicate.nick} на сервере ${duplicate.server}.`;
  if (!email && member.email && value.confirm_unlink !== true)
    return "Для удаления привязки нажмите «Отвязать аккаунт».";
  if (value.manager && (!email || !roleOptions.slice(5).includes(member.source_role)))
    return "Управление сервером доступно только руководителю с привязанной почтой.";
  return "";
}

export function StaffBindingForm({data, modal, setModal, busy}: {
  data: Data | null; modal: Modal; setModal: (next: Modal) => void; busy: boolean;
}) {
  const [accounts, setAccounts] = useState<BindingAccount[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const member = data?.members.find(m => m.id === modal.value.member_id);
  useEffect(() => {
    if (!data?.root || !member) return;
    let active = true;
    setState("loading");
    api.bindingAccounts().then(v => {
      if (active) { setAccounts(v.accounts); setState("ready"); }
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [data?.root, member?.id, retry]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts.filter(a => [a.name, a.email, a.nickname, a.server].some(x => (x || "").toLowerCase().includes(q)))
      .sort((a,b) => (a.name || a.email).localeCompare(b.name || b.email, "ru") || a.email.localeCompare(b.email));
  }, [accounts, query]);
  if (!data?.root || !member) return <p>Привязка доступна только владельцу сайта.</p>;
  const draftEmail = String(modal.value.email || "");
  const selectedEmail = normalizedEmail(draftEmail);
  const validation = bindingError(data, modal.value);
  const update = (patch: Record<string, unknown>) => setModal({...modal, value: {...modal.value, ...patch}});
  const otherServers = (email: string) => email ? data.members.filter(m => m.id !== member.id &&
    m.server !== member.server && normalizedEmail(m.email) === email) : [];
  return (
    <div className="st-binding">
      <div className="st-binding-current">
        <span>Сотрудник · {member.server}</span>
        <strong>{member.nick}</strong>
        <small>Текущая привязка: {member.email || "не привязан"}</small>
        {!!member.binding_peers?.length && <small>{member.binding_conflict ? "Совпадающий ник" : "Общая привязка"}: {[member.server,...member.binding_peers].join(" · ")}</small>}
      </div>
      {member.binding_conflict ? <div className="st-binding-conflict">
        <p className="st-binding-warning">{member.binding_conflict}</p>
        <label className="st-check"><input type="checkbox" checked={modal.value.resolve_locally === true}
          onChange={e => update({resolve_locally:e.target.checked})} disabled={busy}/> Изменить только это досье после проверки</label>
      </div> : !!member.binding_peers?.length && <p className="st-muted">Один аккаунт для этого ника на всех перечисленных серверах. Должности, история и права управления остаются отдельными.</p>}
      <button type="button" className="st-binding-trigger" aria-expanded={open} aria-controls="staff-binding-accounts"
        onClick={() => setOpen(o => !o)} disabled={busy}>
        <span>Выбрать аккаунт сайта</span><span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id="staff-binding-accounts" className="st-binding-dropdown">
        <label className="st-field">
          <span>Поиск аккаунта</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Ник, имя или email" disabled={busy} autoComplete="off" />
        </label>
        {state === "loading" && <p role="status">Загрузка аккаунтов…</p>}
        {state === "error" && <div className="st-binding-error"><p role="alert">Не удалось загрузить список аккаунтов. Можно ввести email вручную.</p>
          <button type="button" onClick={() => setRetry(x => x+1)}>Повторить</button></div>}
        {state === "ready" && <>
          <small>{shown.length} из {accounts.length} аккаунтов</small>
          <div className="st-binding-list" aria-label="Аккаунты сайта">
            {shown.map(account => {
              const email = normalizedEmail(account.email);
              const occupied = conflict(data, member, email, modal.value.resolve_locally === true);
              const other = otherServers(email);
              return <button type="button" key={email} className={"st-binding-option" + (email === selectedEmail ? " is-selected" : "")}
                disabled={busy || !!occupied} aria-pressed={email === selectedEmail}
                onClick={() => { update({email: account.email,confirm_unlink:false}); setOpen(false); }}>
                <strong>{account.nickname || account.name || account.email}</strong>
                {account.nickname && account.name && account.name !== account.nickname && <small>{account.name}</small>}
                <span>{account.email}</span>
                {account.nickname && <small>Подтверждённый ник{account.server ? " · " + (account.server === "hitech-mobile" ? "HiTech Mobile" : account.server === "hitech" ? "HiTech" : account.server) : ""}</small>}
                {occupied ? <small className="st-binding-warning">Уже связан: {occupied.nick} · {occupied.server}</small>
                  : !!other.length && <small>Другой сервер: {other.map(m => m.nick+" · "+m.server).join(", ")}</small>}
              </button>;
            })}
            {!shown.length && <p>{accounts.length ? "Совпадений нет. Измените поиск или введите email вручную." : "Нет аккаунтов, которые уже входили на сайт."}</p>}
          </div>
        </>}
      </div>}
      <label className="st-field">
        <span>Google-почта сотрудника (можно ввести вручную)</span>
        <input type="email" value={draftEmail} onChange={e => update({email:e.target.value,confirm_unlink:false})}
          placeholder="name@example.com" autoComplete="off" disabled={busy}/>
      </label>
      {!!member.email && <button type="button" className="st-binding-unlink" disabled={busy}
        onClick={() => update({email:"",manager:false,confirm_unlink:true})}>Отвязать аккаунт</button>}
      {modal.value.confirm_unlink === true && !selectedEmail && <p className="st-binding-warning" role="status">Привязка будет удалена {modal.value.resolve_locally === true ? "только из этого досье" : "на всех серверах для этого ника"} после сохранения.</p>}
      {validation && <p className="st-binding-warning" role="alert">{validation}</p>}
      <label className="st-check">
        <input type="checkbox" checked={!!modal.value.manager} onChange={e => update({manager:e.target.checked})}
          disabled={busy || !selectedEmail || !roleOptions.slice(5).includes(member.source_role)} />{" "}
        Управление своим сервером (только руководитель по составу)
      </label>
      <p className="st-muted">Проверьте адрес. Выбор изменяет только поле; привязка выполняется после сохранения.</p>
    </div>
  );
}
