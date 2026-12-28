import * as api from "./api";
import type { Data, Settings, Preview } from "./api";
import {clean,fieldLabels} from "./model";
import "./staff-integration-tools.css";
export function StaffSettings({
  data,
  draft,
  setDraft,
  busy,
  change,
  diff,
  setDiff,
  confirm,
  setConfirm,
  syncApply,
}: {
  data: Data;
  draft: Settings;
  setDraft: (v: Settings) => void;
  busy: boolean;
  change: (op: string, v: unknown) => Promise<void>;
  diff: Preview | null;
  setDiff: (v: Preview | null) => void;
  confirm: boolean;
  setConfirm: (v: boolean) => void;
  syncApply: () => Promise<void>;
}) {
  return (
    <>
      <div className="st-block st-sync-settings">
        <div className="st-section-head">
          <h2>Синхронизация</h2>
          <span className="st-pill">
            {data.source_ready ? "Источник подключён" : "Источник не подключён"}
          </span>
        </div>
        <p>
          Последняя сверка: {data.sync?.at || "ещё не проводилась"}. Локальные изменения не записываются автоматически.
        </p>
        <div className="st-modes">
          {(["sheet_to_site", "site_only", "site_to_sheet"] as const).map(
            (mode) => (
              <label
                key={mode}
                className={"st-mode " + (draft.mode === mode ? "selected" : "")}
              >
                <input
                  type="radio"
                  name="sync-mode"
                  checked={draft.mode === mode}
                  onChange={() =>
                    setDraft({
                      ...draft,
                      mode,
                      write:
                        mode === "site_to_sheet"
                          ? draft.write
                          : (Object.fromEntries(
                              api.writeFields.map((f) => [f, false]),
                            ) as Settings["write"]),
                    })
                  }
                />
                <div>
                  <strong>
                    {mode === "sheet_to_site"
                      ? "Таблица → сайт"
                      : mode === "site_only"
                        ? "Только сайт"
                        : "Сайт → таблица"}
                  </strong>

                </div>
              </label>
            ),
          )}
        </div>
        <p className="st-sync-mode-note">{draft.mode==='sheet_to_site'?'Рекомендуется · чтение и локальная сверка, история сохраняется.':draft.mode==='site_only'?'Без чтения и записи Google Sheets.':'Запись только после предпросмотра, явного разрешения и подтверждения.'}</p>
        {draft.mode==='site_to_sheet'?<div className="st-sync-write-options">
          <h3>Разрешения на запись в основную таблицу</h3>
          <p className="st-muted">По умолчанию всё выключено. {data.writer_ready?'Подключение записи настроено.':'Отдельное подключение с правом записи не настроено. Запись заблокирована.'}</p>
          <div className="st-perms">
            {api.writeFields.map(f=><label className="st-check" key={f}><input type="checkbox" checked={draft.write[f]} disabled={!data.writer_ready} onChange={(e)=>setDraft({...draft,write:{...draft.write,[f]:e.target.checked}})}/>{fieldLabels[f]}</label>)}
          </div>
        </div>:<p className="st-sync-write-hint">Запись в таблицу отключена. {!data.writer_ready&&'Отдельное подключение с правом записи не настроено.'}</p>}
        <button
          className="st-primary"
          disabled={
            busy || (draft.mode === "site_to_sheet" && !data.writer_ready)
          }
          onClick={() => change("settings", draft)}
        >
          Сохранить настройки
        </button>
      </div>
      {diff && (
        <div className="st-block">
          <h2>Предпросмотр сверки</h2>
          <p>
            {diff.member_count !== undefined
              ? `${diff.member_count} сотрудников · ${diff.log_count} записей · ${diff.new_logs} новых`
              : "Разрешённые изменения в оригинале"}{" "}
            · {diff.changes.length} различий
          </p>
          <div className="st-diffs">
            {diff.changes.slice(0, 150).map((d, i) => (
              <div key={i} className="st-diff">
                <strong>
                  {d.nick || d.member} · {fieldLabels[d.field] || d.field}
                </strong>
                <span>
                  {clean(d.before)} → {clean(d.after)}
                </span>
              </div>
            ))}
          </div>
          {diff.changes.length > 150 && (
            <p>
              И ещё {diff.changes.length - 150} различий. Первые 150 показаны.
            </p>
          )}
          {data.settings?.mode === "site_to_sheet" && (
            <label className="st-check">
              <input
                type="checkbox"
                checked={confirm}
                onChange={(e) => setConfirm(e.target.checked)}
              />{" "}
              Подтверждаю запись в оригинальную таблицу
            </label>
          )}
          <div className="st-chips">
            <button
              className="st-primary"
              onClick={syncApply}
              disabled={
                busy || (data.settings?.mode === "site_to_sheet" && !confirm)
              }
            >
              Применить{" "}
              {data.settings?.mode === "site_to_sheet"
                ? "в таблице"
                : "на сайте"}
            </button>
            <button onClick={() => setDiff(null)}>Отмена</button>
          </div>
        </div>
      )}
      <p className="st-settings-security">История сохраняется, оригинал не удаляется. Доступ ограничен сервером · Аудит: {data.audit_count ?? 0}</p>
    </>
  );
}
