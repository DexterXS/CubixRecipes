import { useMemo, useState } from "react";
import type { AccessView, Override, Overrides, PermissionEntry } from "./accountAccessModel";
import { permissionName, serverIds } from "./accountAccessModel";

const craftPermission=(p:PermissionEntry)=>p.tab==='editor'||p.tab==='recipe'||p.key==='tab:editor'||p.key==='tab:recipe';
const displayPermission=(p:PermissionEntry)=>p.key==='tab:editor'?'Редактор крафтов':p.key==='tab:recipe'?'Черновики':p.label;

export function AccountPermissionMatrix({ view, selected, values, editable, onChange }: {
  view: AccessView; selected: string; values: Overrides; editable: boolean;
  onChange: (permission: string, value: "" | Override) => void;
}) {
  const [query, setQuery] = useState("");
  const [showOnlyOverrides, setShowOnlyOverrides] = useState(false);
  const scope = selected === "global" ? "global" : "server";
  const groups = useMemo(() => {
    const result = new Map<string, PermissionEntry[]>();
    const needle = query.trim().toLocaleLowerCase("ru");
    for (const permission of view.permissions) {
      if (permission.scope !== scope || (showOnlyOverrides && !values[permission.key])) continue;
      if (needle && !`${permission.key} ${permission.label} ${displayPermission(permission)} ${permission.tab || ""} ${craftPermission(permission)?"Крафты":""}`.toLocaleLowerCase("ru").includes(needle)) continue;
      const group = craftPermission(permission)?"Крафты":permission.tab ? permissionName(view, `tab:${permission.tab}`) : scope === "global" ? "Общие права" : "Без группы";
      result.set(group, [...(result.get(group) || []), permission]);
    }
    return [...result];
  }, [view, scope, query, values, showOnlyOverrides]);
  const servers = serverIds(view);
  const effective = (permission: string) => {
    if (selected !== "global") return (view.current[selected]?.permissions || []).includes(permission) ? "Разрешено" : "Нет доступа";
    const n = servers.filter((id) => view.current[id]?.permissions.includes(permission)).length;
    return servers.length > 0 && n === servers.length ? "Разрешено на всех" : n === 0 ? "Нет доступа" : `Разрешено на ${n}/${servers.length}`;
  };
  return (
    <div className="ac-matrix">
      <div className="ac-matrix-toolbar">
        <label><span>Поиск права</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Название вкладки или действия" /></label>
        <label className="ac-check"><input type="checkbox" checked={showOnlyOverrides} onChange={(e) => setShowOnlyOverrides(e.target.checked)} /> Только исключения</label>
      </div>
      {!groups.length && <p className="ac-empty">Нет прав по выбранным условиям.</p>}
      {groups.map(([group, list]) => (
        <details key={group} className="ac-permission-group" open={query.trim() ? true : undefined}>
          <summary>{group}<span>{list.filter((p) => values[p.key]).length} исключений · {list.length}</span></summary>
          <div className="ac-permission-rows">
            {list.map((permission) => {
              const protectedRole = permission.key === "roles:manage" || permission.key === "role:manage";
              return (
                <div key={permission.key} className="ac-permission-row">
                  <div className="ac-permission-label">
                    <strong>{displayPermission(permission)}</strong>
                    <small>{effective(permission.key)}{permission.critical ? " · Критическое право" : ""}</small>
                  </div>
                  {editable && !protectedRole ? (
                    <select aria-label={displayPermission(permission)} value={values[permission.key] || ""} onChange={(e) => onChange(permission.key, e.target.value as "" | Override)}>
                      <option value="">{scope === "global" || permission.critical ? "Не задано" : "По званию"}</option>
                      <option value="allow">Разрешить</option>
                      <option value="deny">Запретить</option>
                    </select>
                  ) : <span className="ac-tag">{protectedRole ? "Защищено" : values[permission.key] === "allow" ? "Разрешено явно" : values[permission.key] === "deny" ? "Запрещено явно" : "Без исключения"}</span>}
                </div>
              );
            })}
          </div>
        </details>
      ))}
    </div>
  );
}
