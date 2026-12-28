import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MachineCatalogItem } from "../machines/model";
import * as api from "./api";
import type { Data, Member, Preview, Settings, Event } from "./api";
import {
  actionLabels,
  clean,
  dateRange,
  fieldLabels,
  filterEvents,
  filterMembers,
  groupRosterMembers,
  hours,
  initialFilters,
  reqLabels,
  roleOptions,
  statusLabels,
} from "./model";
import type { Filters } from "./model";
import "./staff.css";
import "./staff-dossier.css";
import "./staff-mobile.css";
import "./staff-workspace-layout.css";
import { Timeline } from "./StaffControls";
import { StaffDialog } from "./StaffDialog";
import type { Modal } from "./StaffDialog";
import { StaffFilters } from "./StaffFilters";
import { StaffDossier } from "./StaffDossier";
import { StaffSettings } from "./StaffSettings";
import { StaffRoster } from "./StaffRoster";
import { StaffBusinessPanel } from "./StaffBusinessPanel";
import { StaffRequests } from "./StaffRequests";
import { StaffItems } from "./StaffItems";
import { StaffTelegramLink } from "./StaffTelegramLink";
import { StaffTelegramArchiveHistory } from "./StaffTelegramArchive";
import { NavIcon } from "../navigation/NavIcon";

type Tab = "roster" | "logs" | "stats" | "requests" | "items" | "settings";
const labels: Record<Tab, string> = {
  roster: "Состав",
  logs: "Журнал",
  stats: "Статистика",
  requests: "Заявки",
  items: "Предметы",
  settings: "Настройки",
};
const tabIcons: Record<Tab, string> = {
  roster: "staff",
  logs: "drafts",
  stats: "statistics",
  requests: "tasks",
  items: "itemdb",
  settings: "machines",
};
const limit = 30;
type StaffPageProps = {
  serverId?: string;
  catalog?: readonly MachineCatalogItem[];
  renderIcon?: (raw: string) => ReactNode;
};
export function StaffPage({ serverId, catalog, renderIcon }: StaffPageProps = {}) {
  const [data, setData] = useState<Data | null>(null),
    [tab, setTab] = useState<Tab>("roster"),
    [selected, setSelected] = useState(""),
    [f, setF] = useState<Filters>(initialFilters),
    [df, setDF] = useState<Filters>({ ...initialFilters, active: "" }),
    [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [modal, setModal] = useState<Modal | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null),
    [diff, setDiff] = useState<Preview | null>(null),
    [confirm, setConfirm] = useState(false),
    [online, setOnline] = useState<api.Online[] | null>(null),
    [onlineLoaded, setOnlineLoaded] = useState(""),
    [onlineScope, setOnlineScope] = useState(""),
    [sort, setSort] = useState("role");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const d = await api.load();
      setData(d);
      setDraft(d.settings);
      if (d.own.length === 1 && !d.root && !d.managed_servers.length)
        setSelected(d.own[0]);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    setPage(1);
  }, [f, sort]);
  useEffect(() => {
    setOnline(null);
    setOnlineLoaded("");
    setOnlineScope("");
  }, [selected, df.first, df.last]);
  const currentOnlineScope = JSON.stringify([selected, df.first, df.last]);
  const onlineScopeRef = useRef(currentOnlineScope);
  onlineScopeRef.current = currentOnlineScope;
  const onlineRequestRef = useRef(0);
  const member = data?.members.find((p) => p.id === selected);
  const related = member && data ? groupRosterMembers(data.members).find(g => g.members.some(p => p.id === member.id))?.members || [member] : [];
  const manager =
    !!data &&
    (data.root || (!!member && data.managed_servers.includes(member.server)));
  const people = useMemo(
    () =>
      filterMembers(data?.members || [], f).sort((a, b) =>
        sort === "nick"
          ? a.nick.localeCompare(b.nick)
          : sort === "warnings"
            ? b.warnings - a.warnings
            : sort === "balance"
              ? b.balance - a.balance
              : roleOptions.indexOf(b.role) - roleOptions.indexOf(a.role) ||
                a.nick.localeCompare(b.nick),
      ),
    [data, f, sort],
  );
  const history = useMemo(
    () =>
      filterEvents(
        data?.events || [],
        df,
        selected ? new Set([selected]) : undefined,
      ),
    [data, df, selected],
  );
  const events = useMemo(
    () =>
      filterEvents(
        data?.events || [],
        f,
        f.server || f.role
          ? new Set(
              filterMembers(data?.members || [], {
                ...f,
                q: "",
                active: "",
              }).map((p) => p.id),
            )
          : undefined,
      ),
    [data, f],
  );
  function switchTab(t: Tab) {
    setTab(t);
    setSelected("");
    setError("");
    setPage(1);
    setDiff(null);
  }
  async function change(op: string, v: unknown) {
    if (!data) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const d = await api.mutate(data.revision, op, v);
      setData(d);
      setDraft(d.settings);
      setModal(null);
      setDiff(null);
      setMessage("Сохранено только на сайте");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function syncPreview() {
    setBusy(true);
    setError("");
    setMessage("");
    setDiff(null);
    setConfirm(false);
    try {
      setDiff(await api.preview());
      setTab("settings");
      setSelected("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function syncApply() {
    if (!diff) return;
    setBusy(true);
    setError("");
    try {
      const d = await api.apply(diff, confirm);
      setData(d);
      setDraft(d.settings);
      setDiff(null);
      setConfirm(false);
      setMessage(
        d.settings?.mode === "site_to_sheet"
          ? "Запись отправлена в таблицу"
          : "Сверка завершена. Основная таблица не изменялась.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadOnline() {
    if (!member) return;
    const range =
      df.first && df.last ? { first: df.first, last: df.last } : dateRange(30);
    const scope = currentOnlineScope;
    const generation = ++onlineRequestRef.current;
    setBusy(true);
    setError("");
    try {
      const result = await api.online(member.id, range.first, range.last);
      if (onlineScopeRef.current !== scope || onlineRequestRef.current !== generation) return;
      setOnline(result);
      setOnlineLoaded(`${range.first} — ${range.last}`);
      setOnlineScope(scope);
    } catch (e) {
      if (onlineScopeRef.current === scope && onlineRequestRef.current === generation) setError((e as Error).message);
    } finally {
      if (onlineRequestRef.current === generation) setBusy(false);
    }
  }
  const editEvent = (e: Event) =>
    setModal({
      type: "log",
      title: "Исправить запись",
      value: { event_id: e.id, description: e.description, reason: "" },
    });
  const modify = (kind: string, p: Member) =>
    setModal({
      type: "action",
      title: actionLabels[kind],
      value: { member_id: p.id, kind, amount: 1, reason: "" },
    });
  const setValue = (key: string, value: unknown) =>
    setModal((old) =>
      old ? { ...old, value: { ...old.value, [key]: value } } : null,
    );
  const filters = (
    <StaffFilters
      tab={tab}
      data={data}
      f={f}
      setF={setF}
      sort={sort}
      setSort={setSort}
    />
  );
  if (!data)
    return (
      <section className="staff-page">
        <h1>Управление персоналом</h1>
        {error ? (
          <p role="alert">
            {error} <button onClick={refresh}>Повторить</button>
          </p>
        ) : (
          <p role="status">Загрузка…</p>
        )}
      </section>
    );
  const allowedTabs: Tab[] = data.root
    ? ["roster", "logs", "stats", "requests", "items", "settings"]
    : ["roster", "logs", "stats", "requests", "items"];
  return (
    <section className="staff-page">
      <header className={`st-top st-workspace-head ${data.root ? "has-sync" : ""}`}>
        <div className="st-workspace-heading">
          <div className="st-eyebrow">CUBIXWORLD / STAFF</div>
          <h1>Управление персоналом</h1>
          <p>HiTech · HiTech Mobile</p>
        </div>
        <div className="st-top-actions">
          {data.root && (
            <span className="st-pill st-sync-mode">
              {data.settings?.mode === "sheet_to_site"
                ? "Таблица → сайт · Только чтение"
                : data.settings?.mode === "site_only"
                  ? "Только сайт"
                  : "Сайт → таблица"}
            </span>
          )}
          <button className="st-refresh" type="button" aria-label="Обновить данные" title="Обновить данные" onClick={refresh} disabled={busy}>
            ↻
          </button>
          {data.root && (
            <button
              className="st-primary st-sync-button"
              type="button"
              aria-label="Актуализировать"
              title="Предпросмотр актуализации данных"
              onClick={syncPreview}
              disabled={
                busy ||
                !data.source_ready ||
                data.settings?.mode === "site_only"
              }
            >
              <span className="st-sync-label-full">Актуализировать</span>
              <span className="st-sync-label-short" aria-hidden="true">Сверить</span>
            </button>
          )}
        </div>
      </header>
      <nav className="st-tabs st-workspace-tabs" aria-label="Персонал">
        {allowedTabs.map((t) => (
          <button
            key={t}
            type="button"
            className={tab === t ? "active" : ""}
            aria-current={tab === t ? "page" : undefined}
            title={labels[t]}
            onClick={() => switchTab(t)}
          >
            <NavIcon name={tabIcons[t]} />
            <span>{labels[t]}</span>
          </button>
        ))}
      </nav>
      {(data.root || data.own.length > 0 || data.managed_servers.length > 0) && (
        <StaffTelegramLink />
      )}
      {busy && (
        <div role="status" className="st-loading">
          Обработка…
        </div>
      )}
      {error && !modal && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="st-notice" role="status">
          {message}
        </p>
      )}
      {!data.root && !data.own.length && !data.managed_servers.length ? (
        <div className="st-empty">
          <h2>Почта пока не привязана</h2>
          <p>
            Попросите владельца сайта связать ваш игровой ник с
            Google-аккаунтом. Данные состава скрыты до подтверждения.
          </p>
        </div>
      ) : (
        <>
          {tab === "roster" && !member && (
            <StaffRoster
              data={data}
              people={people}
              filters={filters}
              page={page}
              setPage={setPage}
              setSelected={setSelected}
              setDF={setDF}
            />
          )}
          {tab === "roster" && member && (
            <StaffDossier
              data={data}
              member={member}
              related={related}
              manager={manager}
              setSelected={setSelected}
              setModal={setModal}
              modify={modify}
              df={df}
              setDF={setDF}
              online={onlineScope === currentOnlineScope ? online : null}
              onlineLoaded={onlineLoaded}
              busy={busy}
              loadOnline={loadOnline}
              history={history}
              editEvent={editEvent}
            />
          )}
          {tab === "logs" && (
            <>
              {filters}
              <div className="st-section-head">
                <h2>Журнал событий</h2>
                <small>{events.length} записей</small>
              </div>
              <Timeline
                events={events}
                editable={data.root}
                onEdit={editEvent}
              />
              <StaffTelegramArchiveHistory data={data} serverId={serverId} />
            </>
          )}
          {tab === "stats" && <StaffBusinessPanel data={data} events={events} filters={filters} serverId={serverId} onChanged={()=>void refresh()} />}
          {tab === "requests" && (
            <StaffRequests data={data} f={f} setF={setF} setModal={setModal} />
          )}
          {tab === "items" && <StaffItems data={data} setModal={setModal} serverId={serverId} catalog={catalog} renderIcon={renderIcon} />}
          {tab === "settings" && data.root && draft && (
            <StaffSettings
              data={data}
              draft={draft}
              setDraft={setDraft}
              busy={busy}
              change={change}
              diff={diff}
              setDiff={setDiff}
              confirm={confirm}
              setConfirm={setConfirm}
              syncApply={syncApply}
            />
          )}
        </>
      )}
      <StaffDialog
        serverId={serverId}
        catalog={catalog}
        renderIcon={renderIcon}
        modal={modal}
        data={data}
        busy={busy}
        error={error}
        setModal={setModal}
        setValue={setValue}
        change={change}
      />
    </section>
  );
}
