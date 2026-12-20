import { Fragment, type ReactNode } from 'react';
import './NeiModGroups.css';

interface ModGroupsProps<T> {
  groups: { id: string; first: T; count: number; expanded: boolean; page: number; pageCount: number; items: T[] }[];
  toggle: (id: string) => void;
  changePage: (id: string, delta: number) => void;
  renderItem: (entry: T) => ReactNode;
  renderIcon: (entry: T) => ReactNode;
  english: boolean;
}

const labels = new Map([
  ['minecraft', 'Minecraft'], ['ic2', 'IndustrialCraft 2'], ['appliedenergistics2', 'Applied Energistics 2'],
  ['thermalexpansion', 'Thermal Expansion'], ['draconicevolution', 'Draconic Evolution']
]);

export function NeiModGroups<T>({ groups, toggle, changePage, renderItem, renderIcon, english }: ModGroupsProps<T>) {
  return <>{groups.map(({ id, first, count, expanded, page, pageCount, items }) => {
    const title = labels.get(id) ?? id.charAt(0).toUpperCase() + id.slice(1);
    return <Fragment key={id}>
      <div className="nei-mod-row">
        <button type="button" className="nei-mod-toggle" data-testid={`nei-mod-${id}`}
          aria-expanded={expanded} title={`${title} · ${id}`} onClick={() => toggle(id)}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
          <span className="nei-mod-symbol" aria-hidden="true">{renderIcon(first) ?? title.slice(0, 2)}</span>
          <span className="nei-mod-title">{title}</span>
          <span className="nei-mod-count">{count}</span>
        </button>
        {expanded && pageCount > 1 && <div className="nei-mod-pager">
          <button type="button" aria-label={`${title} · ${english ? 'Previous' : 'Назад'}`} disabled={!page} onClick={() => changePage(id, -1)}>‹</button>
          <span>{page + 1}/{pageCount}</span>
          <button type="button" aria-label={`${title} · ${english ? 'Next' : 'Вперёд'}`} disabled={page + 1 >= pageCount} onClick={() => changePage(id, 1)}>›</button>
        </div>}
      </div>
      {expanded && items.map(renderItem)}
    </Fragment>;
  })}</>;
}
