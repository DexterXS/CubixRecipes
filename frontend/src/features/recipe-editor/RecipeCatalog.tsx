import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ItemSprite } from '../icons/ItemSprite';

import {
  browseRecipes,
  type RecipeBrowseItem,
  type RecipeBrowseResponse,
  type RecipeBrowseStation
} from '../../services/api/recipes';

import { ServerRecipeCatalog } from './ServerRecipeCatalog';
import type { ServerRecipeEditorPreview } from '../../services/api/serverRecipes';
import './RecipeCatalog.css';

interface RecipeCatalogProps {
  onOpenRecipe: (recipeUid: string) => Promise<void> | void;
  onOpenServerRecipe?: (preview: ServerRecipeEditorPreview)=>boolean|Promise<boolean>;
  english?: boolean;
  activeServerId?: string;
  resolveOutputTitle?: (raw: string) => string;
  renderOutputIcon?: (raw: string, iconUrl?: string | null, title?: string) => ReactNode;
}

const STATIONS: Array<{ value: RecipeBrowseStation; ru: string; en: string }> = [
  { value: 'all', ru: 'Все рецепты', en: 'All recipes' },
  { value: 'hypercube', ru: 'Гиперкуб', en: 'HyperCube' },
  { value: 'cubixcraft', ru: 'CubixCraft', en: 'CubixCraft' },
  { value: 'avaritia', ru: 'Невероятный верстак', en: 'Extreme Crafting' },
  { value: 'crafting', ru: 'Обычный верстак 3×3', en: 'Crafting table 3×3' },
  { value: 'inventory', ru: 'Подходит для инвентаря 2×2', en: 'Fits inventory 2×2' }
];

function outputRaw(item: RecipeBrowseItem): string {
  return (item.output_raw || 'Без результата').replace(/\s*\*\s*\d+\s*$/s, '').trim();
}

function outputLabel(item: RecipeBrowseItem, name: string): string {
  const amount = Number.isFinite(item.output_amount) && (item.output_amount ?? 1) > 1
    ? ` ×${item.output_amount}`
    : '';
  return `${name}${amount}`;
}

function gridLabel(item: RecipeBrowseItem, english: boolean): string {
  const width = item.grid_w ?? 0;
  const height = item.grid_h ?? 0;
  if (item.station === 'hypercube' || item.recipe_type === 'hypercube') {
    return '6×3×3';
  }
  if (item.station === 'inventory' || (width === 2 && height === 2)) {
    return english ? 'Fits inventory 2×2' : 'Подходит для инвентаря 2×2';
  }
  if (width > 0 && height > 0) return `${width}×${height}`;
  return english ? 'size unknown' : 'размер не указан';
}

function stationLabel(station: string | undefined, english: boolean): string {
  return STATIONS.find((entry) => entry.value === station)?.[english ? 'en' : 'ru']
    ?? station
    ?? (english ? 'Recipe' : 'Рецепт');
}

export function RecipeCatalog(props: RecipeCatalogProps) {
  const serverId = props.activeServerId ?? window.localStorage.getItem('active_server_id') ?? 'hitech';
  return <RecipeCatalogScope key={serverId} {...props} activeServerId={serverId}/>;
}
function RecipeCatalogScope({ onOpenRecipe, onOpenServerRecipe, english = false, resolveOutputTitle, renderOutputIcon, activeServerId }: RecipeCatalogProps) {
  const [open, setOpen] = useState(true);
  const [source, setSource] = useState<'cloud'|'server'>('cloud');
  const [serverTotal, setServerTotal] = useState<number|null>(null);
  const [station, setStation] = useState<RecipeBrowseStation>('all');
  const [modId, setModId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [response, setResponse] = useState<RecipeBrowseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || source !== 'cloud') return undefined;
    let cancelled = false;
    setResponse((current) => current && current.station === station && current.q === query && current.page === page && (current.mod_id ?? '') === modId ? current : null);
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      void browseRecipes({ station, query, modId, page, pageSize: 30 })
        .then((next) => { if (!cancelled) setResponse(next); })
        .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, query ? 220 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [modId, open, page, query, station, source]);

  function changeStation(next: RecipeBrowseStation) {
    setStation(next);
    setPage(1);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setPage(1);
  }

  function changeMod(value: string) {
    setModId(value);
    setPage(1);
  }

  async function openRecipe(item: RecipeBrowseItem) {
    setOpeningUid(item.recipe_uid);
    setError('');
    try {
      await onOpenRecipe(item.recipe_uid);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setOpeningUid(null);
    }
  }

  const pageCount = Math.max(1, response?.pages ?? 1);
  const counts = response?.category_counts ?? {};
  const mods = Object.entries(response?.mod_counts ?? {}).sort(([left], [right]) => left.localeCompare(right));
  const rangeLabel = useMemo(() => {
    if (!response?.total) return english ? 'No recipes' : 'Рецептов не найдено';
    const from = (response.page - 1) * response.page_size + 1;
    const to = Math.min(response.total, response.page * response.page_size);
    return english ? `${from}–${to} of ${response.total}` : `${from}–${to} из ${response.total}`;
  }, [english, response]);

  return (
    <section className="recipe-catalog" aria-label={english ? 'Recipe catalog' : 'Каталог рецептов'}>
      <button
        type="button"
        className="recipe-catalog-toggle secondary-button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        <strong>{english ? 'Recipe catalog' : 'Каталог рецептов'}</strong>
        {source === 'cloud' ? (response ? <span className="recipe-catalog-total">{response.total}</span> : null) : serverTotal !== null ? <span className="recipe-catalog-total">{serverTotal}</span> : null}
      </button>
      {open ? (
        <div className="recipe-catalog-body">
          <div className="recipe-catalog-source-switch" aria-label={english ? 'Catalog source' : 'Источник каталога'}>
            <button type="button" aria-pressed={source==='cloud'} onClick={()=>setSource('cloud')}>{english?'☁️ Cloud':'☁️ Облако'}</button>
            <button type="button" aria-pressed={source==='server'} onClick={()=>setSource('server')}>{english?'📡 Server':'📡 Сервер'}</button>
          </div>
          {source==='server' ? <ServerRecipeCatalog serverId={activeServerId || 'hitech'} english={english} resolveOutputTitle={resolveOutputTitle} renderOutputIcon={renderOutputIcon} onCount={setServerTotal} onOpenInEditor={onOpenServerRecipe}/> : <>
          <div className="recipe-catalog-filters">
            <label className="recipe-catalog-search">
              <span>{english ? 'Search' : 'Поиск'}</span>
              <input
                aria-label={english ? 'Search recipes' : 'Поиск рецептов'}
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                placeholder={english ? 'Name, ID, group, file…' : 'Название, ID, группа, файл…'}
              />
            </label>
            <label className="recipe-catalog-station">
              <span>{english ? 'Crafting condition' : 'Условие крафта'}</span>
              <select aria-label={english ? 'Crafting condition' : 'Условие крафта'} value={station} onChange={(event) => changeStation(event.target.value as RecipeBrowseStation)}>
                {STATIONS.map((entry) => <option key={entry.value} value={entry.value}>{english ? entry.en : entry.ru}{counts[entry.value] !== undefined ? ` (${counts[entry.value]})` : ''}</option>)}
              </select>
            </label>
            <label className="recipe-catalog-mod">
              <span>{english ? 'Output mod' : 'Мод результата'}</span>
              <select aria-label={english ? 'Output mod' : 'Мод результата'} value={modId} onChange={(event) => changeMod(event.target.value)}>
                <option value="">{english ? 'All mods' : 'Все моды'}{response?.mod_counts ? ` (${Object.values(response.mod_counts).reduce((sum, count) => sum + count, 0)})` : ''}</option>
                {mods.map(([id, count]) => <option key={id} value={id}>{id} ({count})</option>)}
              </select>
            </label>
          </div>
          {loading ? <div className="recipe-catalog-state" role="status">{english ? 'Loading recipes…' : 'Загружаю рецепты…'}</div> : null}
          {error ? <div className="recipe-catalog-state recipe-catalog-error" role="alert">{error}</div> : null}
          {!loading && !error && response && response.items.length === 0 ? <div className="recipe-catalog-state">{rangeLabel}</div> : null}
          <div className="recipe-catalog-list" aria-live="polite">
            {response?.items.map((item) => {
              const raw = outputRaw(item);
              const resolvedTitle = resolveOutputTitle?.(raw);
              const name = (english ? item.display_en || item.display_ru : item.display_ru || item.display_en)
                || (resolvedTitle && resolvedTitle !== raw ? resolvedTitle : '') || raw;
              const title = outputLabel(item, name);
              return (
              <button
                key={item.recipe_uid}
                type="button"
                className="recipe-catalog-row"
                disabled={openingUid !== null || loading}
                onClick={() => void openRecipe(item)}
                aria-label={`${english ? 'Open' : 'Открыть'} ${title}`}
              >
                <span className="recipe-catalog-icon" aria-hidden="true">
                  {renderOutputIcon?.(raw, item.icon_url, name) ?? <ItemSprite imageUrl={item.icon_url} alt="" fallback={<span>?</span>} />}
                </span>
                <span className="recipe-catalog-row-main">
                  <strong title={title}>{title}</strong>
                  {name !== raw ? <small className="recipe-catalog-raw" title={raw}>{raw}</small> : null}
                  <small>{stationLabel(item.station, english)} · {gridLabel(item, english)}</small>
                  {item.mod_id ? <small>{item.mod_id}</small> : null}
                </span>
                <span className="recipe-catalog-row-meta">
                  {item.recipe_group ? <small>{item.recipe_group}</small> : null}
                  {item.source_path ? <small title={item.source_path}>{item.source_path.split(/[\\/]/).pop() || item.source_path}</small> : null}
                  <code title={item.recipe_uid}>{item.recipe_uid}</code>
                  {openingUid === item.recipe_uid ? <small>{english ? 'Opening…' : 'Открываю…'}</small> : null}
                </span>
              </button>
            ); })}
          </div>
          <div className="recipe-catalog-footer">
            <span>{rangeLabel}</span>
            <div className="recipe-catalog-pages">
              <button type="button" className="ghost-button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label={english ? 'Previous page' : 'Предыдущая страница'}>‹</button>
              <span>{page} / {pageCount}</span>
              <button type="button" className="ghost-button" disabled={page >= pageCount || loading} onClick={() => setPage((value) => Math.min(pageCount, value + 1))} aria-label={english ? 'Next page' : 'Следующая страница'}>›</button>
            </div>
          </div>
          </>}
        </div>
      ) : null}
    </section>
  );
}
