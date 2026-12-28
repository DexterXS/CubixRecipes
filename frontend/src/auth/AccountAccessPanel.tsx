import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AuthUser } from "../types";
import { ranks } from "./ranks";
import { modeLabels } from "./accountAccessModel";
import { AccountAccessEditor } from "./AccountAccessEditor";
import "./account-access.css";

type Status = "owner" | "legacy" | "pending" | "verified" | "rejected";
const statusLabels: Record<Status, string> = {
  owner: "Владелец",
  legacy: "Без привязки",
  pending: "Ожидает проверки",
  verified: "Подтверждён",
  rejected: "Отклонён",
};
const statusOrder: Status[] = ["pending", "owner", "verified", "legacy", "rejected"];
function userStatus(user: AuthUser): Status {
  return user.is_root_admin ? "owner" : user.identity?.status ?? "legacy";
}
function UserAvatar({ user }: { user: AuthUser }) {
  const name = user.identity?.nickname || user.name || user.email;
  return (
    <span className="ac-avatar" aria-hidden="true">
      {user.avatar_url ? <img src={user.avatar_url} alt="" /> : name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export type AccountAccessPanelProps = {
  users: AuthUser[];
  status: string;
  isOwner: boolean;
  onRefresh: () => Promise<void>;
  onSaved?: () => Promise<void> | void;
  renderIdentityReview: (user: AuthUser) => ReactNode;
};

/** Only choosing an account opens its read-only detail. Edits are explicit in the editor. */
export function AccountAccessPanel({
  users, status, isOwner, onRefresh, onSaved, renderIdentityReview,
}: AccountAccessPanelProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = users.find((user) => user.id === selectedId);
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedOnce = useRef(false);
  useEffect(() => {
    if (selectedId !== null) selectedOnce.current = true;
    if (selectedOnce.current && window.matchMedia?.("(max-width: 1000px)").matches) {
      // The technical section owns its own scroll container. Reset only this
      // account panel on a list/detail transition, not the whole application.
      panelRef.current?.scrollIntoView?.({ block: "start" });
    }
  }, [selectedId]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("ru");
    return users.filter((user) => {
      const currentStatus = userStatus(user);
      if (filter !== "all" && currentStatus !== filter) return false;
      const haystack = [user.email, user.name, user.identity?.nickname, user.identity?.server, ranks[user.role], modeLabels[user.access_mode || "legacy"], statusLabels[currentStatus]]
        .filter(Boolean).join(" ").toLocaleLowerCase("ru");
      return !term || haystack.includes(term);
    }).sort((a, b) => statusOrder.indexOf(userStatus(a)) - statusOrder.indexOf(userStatus(b)) || a.email.localeCompare(b.email));
  }, [users, query, filter]);
  const pending = users.filter((user) => userStatus(user) === "pending").length;
  const loading = /^Loading users/i.test(status);
  return (
    <div ref={panelRef} className={`account-access ${selected ? "ac-has-selection" : ""}`}>
      <div className="ac-list-panel">
        <div className="ac-list-heading">
          <div>
            <strong>Аккаунты · {users.length}</strong>
            <small>{pending ? `${pending} ожидают проверки` : "Управление доступом"}</small>
          </div>
          <button type="button" className="secondary-button ac-refresh" onClick={() => void onRefresh()} disabled={loading}>
            <span aria-hidden="true">↻</span> Обновить
          </button>
        </div>
        <div className="ac-list-filters">
          <label>
            <span>Поиск аккаунта</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Почта или ник" />
          </label>
          <label>
            <span>Статус</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value as "all" | Status)}>
              <option value="all">Все</option>
              {statusOrder.map((id) => <option value={id} key={id}>{statusLabels[id]}</option>)}
            </select>
          </label>
        </div>
        {status && !/^Users: /i.test(status) && <small role="status">{loading ? "Загрузка аккаунтов…" : status}</small>}
        <div className="ac-user-list" aria-label="Список аккаунтов">
          {filtered.map((user) => {
            const currentStatus = userStatus(user);
            return (
              <button
                type="button"
                key={user.id}
                className="ac-user-card"
                aria-pressed={selectedId === user.id}
                onClick={() => setSelectedId(user.id)}
              >
                <UserAvatar user={user} />
                <span className="ac-user-info">
                  <strong>{user.identity?.nickname || user.name || user.email}</strong>
                  {(user.identity?.nickname || user.name) && <small>{user.email}</small>}
                  <span className="ac-user-meta">
                    <span className={`ac-tag ac-status-${currentStatus}`}>{statusLabels[currentStatus]}</span>
                    {!user.is_root_admin && <span>{user.access_mode && user.access_mode !== "legacy" ? modeLabels[user.access_mode] : (ranks[user.role] || user.role) + " · старый режим"}</span>}
                  </span>
                </span>
                <span className="ac-chevron" aria-hidden="true">›</span>
              </button>
            );
          })}
          {!filtered.length && !loading && <p className="ac-empty">Нет аккаунтов по выбранным условиям.</p>}
        </div>
      </div>
      <div className="ac-detail-panel">
        {selected ? (
          <>
            <button type="button" className="ac-back secondary-button" onClick={() => setSelectedId(null)}>‹ К списку аккаунтов</button>
            <div className="ac-account-heading">
              <UserAvatar user={selected} />
              <div>
                <strong>{selected.identity?.nickname || selected.name || selected.email}</strong>
                <small>{selected.email}</small>
                <span className={`ac-tag ac-status-${userStatus(selected)}`}>{statusLabels[userStatus(selected)]}</span>
              </div>
            </div>
            {selected.identity?.nickname && <p className="ac-identity">Ник: <b>{selected.identity.nickname}</b>{selected.identity.server ? ` · ${selected.identity.server}` : ""}</p>}
            {selected.identity?.status === "pending" && selected.identity.nickname && (
              <section className="ac-surface ac-verification">
                <h4>Подтверждение ника</h4>
                {renderIdentityReview(selected)}
              </section>
            )}
            {selected.is_root_admin ? (
              <p className="ac-info">Аккаунт владельца сайта не ограничивается индивидуальными правами.</p>
            ) : isOwner ? (
              <AccountAccessEditor
                key={selected.id}
                user={selected}
                blocked={selected.identity?.status === "pending"}
                onSaved={onSaved}
              />
            ) : (
              <p className="ac-info">Изменение индивидуального доступа доступно только владельцу сайта.</p>
            )}
          </>
        ) : (
          <div className="ac-unselected">
            <strong>Выберите аккаунт</strong>
            <p>Посмотрите действующие права, затем при необходимости откройте редактирование. Сами по себе просмотр и выбор аккаунта ничего не меняют.</p>
          </div>
        )}
      </div>
    </div>
  );
}
