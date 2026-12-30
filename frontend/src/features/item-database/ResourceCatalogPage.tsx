import {useNei3DSource} from '../../services/atlas/Nei3DSourceProvider';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAtlasV2Index, getItemPanelAtlas } from '../../services/api';
import { listResources, readResourceProfile, readSimilarResources, updateResourceProgression, type ResourceProgression, type ResourceCatalogList, type ResourceModFacet, type ResourceModProfile, type ResourcePrice, type ResourceProfile, type ResourceRecipe, type SimilarResources, type ResourceSimilarityMode, type ResourceStage } from '../../services/api/resourceCatalog';
import { createAtlasLookup } from '../../services/atlas/atlasLookup';
import { ItemSprite } from '../icons/ItemSprite';
import { ResourceAnnotationDialog } from './ResourceAnnotationDialog';
import { ResourceColorPalette } from './ResourceColorPalette';
import { ResourceStageBadge, ResourceProgressionDetails, STAGES, STAGE_LABELS } from './ResourceProgression';
import { semanticLabel, semanticTag, semanticSource, modDomainLabel, modFamilyLabel, modRelationLabel } from './resourceLabels';
import { ApiConflictError } from '../../services/api/client';
import './ResourceCatalogPage.css';

type Props = { serverId: string; canEdit?: boolean; canManagePrices?: boolean; onArchive?: () => void; onOpenPrices?: () => void; onOpenRecipe?: (uid: string) => void };
const PAGE_SIZE = 100;
const unknown = 'Неизвестно';
const textOrUnknown = (value: string | null | undefined) => value?.trim() || unknown;
const arrayOrUnknown = (value: string[] | undefined) => value?.length ? value.map(semanticLabel).join(', ') : unknown;
const stations: Record<string, string> = { hypercube: 'Гиперкуб', cubixcraft: 'CubixCraft', avaritia: 'Невероятный верстак', crafting: 'Верстак 3×3', inventory: 'Сетка 2×2', shaped: 'Форменный рецепт', shapeless: 'Бесформенный рецепт' };
const number = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 20 });
const propertyNames: Record<string,string> = {category:'Категория',roles:'Роли',material:'Материал',form:'Форма',colors:'Цвет',rarity:'Редкость',purpose:'Назначение',research:'Есть источники',research_reference:'Версия источника не подтверждена',recipe_description:'Описание по крафтам сайта',appearance:'Точный визуальный источник',display_palette:'Измеренная палитра',accessibility:'Доступность по рецептам',progression:'Этап развития'};
const accessibilityNames: Record<string,string> = {unknown:'Неизвестно',craftable:'Есть рецепт получения',ingredient:'Используется в рецептах',craftable_and_ingredient:'Есть получение и использование'};
const priceText = (price: ResourcePrice) => {
  const valid = price.price !== null && Number.isFinite(price.price);
  switch (price.status) {
    case 'installed': return { label: 'Установленная минималка', value: valid ? number(price.price!) + ' куб / шт.' : unknown };
    case 'manual': return { label: 'Минималка · правка на сайте', value: valid ? number(price.price!) + ' куб / шт.' : unknown };
    case 'derived': return { label: 'Расчётная минималка', value: valid ? number(price.price!) + ' куб / шт.' : unknown };
    case 'derived_partial': return { label: 'Расчётная · неполная', value: valid && price.price! > 0 ? number(price.price!) + ' куб + X / шт.' : 'X куб / шт.' };
    case 'ambiguous': return { label: 'Минималка', value: 'Несколько правил — уточняется' };
    default: return { label: 'Минималка', value: 'Цена неизвестна' };
  }
};
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);

function DetailField({ name, value, source }: { name: string; value: string; source?: string }) {
  return <div className="resource-field"><span>{name}</span><strong title={source ? `Источник: ${semanticSource(source)}` : undefined}>{value}</strong></div>;
}

function RecipeExamples({ title, count, recipes, onOpenRecipe }: { title: string; count: number; recipes: ResourceRecipe[]; onOpenRecipe?: (uid: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [recipes]);
  return <details className="resource-recipe-group" open={Boolean(recipes.length)}>
    <summary>{title}<b>{number(count)}</b></summary>
    {recipes.length ? <ul>{(expanded ? recipes : recipes.slice(0,3)).map((recipe, idx) => <li key={recipe.uid + ':' + idx}>
      <button type="button" className="resource-recipe-link" disabled={!onOpenRecipe} onClick={() => onOpenRecipe?.(recipe.uid)} title={recipe.raw}>
        <strong>{recipe.name || recipe.raw}{recipe.output_amount && recipe.output_amount > 1 ? ` ×${number(recipe.output_amount)}` : ''}</strong><span>{stations[recipe.station || recipe.recipe_type] || recipe.station || recipe.recipe_type || unknown}</span>
      </button>
    </li>)}{recipes.length>3&&<li><button type="button" className="resource-quiet" onClick={()=>setExpanded(x=>!x)}>{expanded ? 'Свернуть примеры' : `Ещё примеры (${recipes.length-3})`}</button></li>}</ul> : <p className="resource-muted">{count === 0 ? 'В доступных рецептах не найдено.' : 'Примеры не загружены.'}</p>}
  </details>;
}


function ModClassification({ profile, onDomain, onFamily }: { profile?: ResourceModProfile; onDomain: (id: string) => void; onFamily: (id: string) => void }) {
  const title = profile?.source === 'curated' ? 'Справочная классификация известных семейств; связи не доказывают зависимости между модами' : 'Справочные сведения о семействе не установлены';
  return <section className="resource-mod-profile" aria-label="Классификация мода" title={title}>
    <strong>🧩 Мод</strong>
    {profile ? <>
      {profile.domain ? <button className="resource-tag" type="button" onClick={() => onDomain(profile.domain!)} title={profile.domain}>{modDomainLabel(profile.domain)}</button> : <span className="resource-muted">Направление неизвестно</span>}
      {profile.family ? <button className="resource-tag" type="button" onClick={() => onFamily(profile.family!)} title={profile.family}>{modFamilyLabel(profile.family)}</button> : <span className="resource-muted">Семейство неизвестно</span>}
      <span className="resource-mod-relation" title={profile.relation}>{modRelationLabel(profile.relation)}</span>
      {profile.parent_mods?.length > 0 && <span className="resource-mod-links"><b>Основа:</b> {profile.parent_mods.join(', ')}</span>}
      {profile.related_mods?.length > 0 && <span className="resource-mod-links"><b>Связанные:</b> {profile.related_mods.join(', ')}</span>}
    </> : <span className="resource-muted">Не классифицировано</span>}
  </section>;
}

export function ResourceCatalogPage(props: Props) {
  // Remount the scope on server switch. Async requests and edit dialogs from
  // the old server can never populate this server's screen.
  return <ResourceCatalogScope key={props.serverId} {...props} />;
}
function ResourceCatalogScope({ serverId, canEdit, canManagePrices, onArchive, onOpenPrices, onOpenRecipe }: Props) {
  const nei3dSource=useNei3DSource();
  const nei3dLookup=nei3dSource.lookup?.serverId===serverId?nei3dSource.lookup:null;
  const [query, setQuery] = useState('');
  const [mod, setMod] = useState('');
  const [domain, setDomain] = useState('');
  const [family, setFamily] = useState('');
  const [tag, setTag] = useState('');
  const [stage, setStage] = useState('');
  const stageFilter = stage === '' ? undefined : Number(stage) as ResourceStage;
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<ResourceCatalogList | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<ResourceProfile | null>(null);
  const [profileError, setProfileError] = useState('');
  const [similar, setSimilar] = useState<SimilarResources | null>(null);
  const [similarMode, setSimilarMode] = useState<ResourceSimilarityMode>('semantic');
  const [similarError, setSimilarError] = useState('');
  const [similarLoading, setSimilarLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [profileRevision, setProfileRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [stageSaving, setStageSaving] = useState(false);
  const [stageError, setStageError] = useState('');
  const stageRequest = useRef<AbortController|null>(null);
  useEffect(() => () => stageRequest.current?.abort(), []);
  const [coverageRefreshing, setCoverageRefreshing] = useState(false);
  const coverageRequest = useRef<AbortController|null>(null);
  const [atlas, setAtlas] = useState<Awaited<ReturnType<typeof getItemPanelAtlas>> | null>(null);
  const [atlasV2, setAtlasV2] = useState<Awaited<ReturnType<typeof getAtlasV2Index>> | null>(null);
  const detailRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    void getItemPanelAtlas(serverId).then(value => { if (!cancelled) setAtlas(value); }).catch(() => {});
    void getAtlasV2Index(serverId).then(value => { if (!cancelled) setAtlasV2(value); }).catch(() => {});
    return () => { cancelled = true; };
  }, [serverId]);
  const lookup = useMemo(() => createAtlasLookup({ nei3d:nei3dLookup, primaryAtlas: atlas, atlasV2Index: atlasV2 }), [atlas, atlasV2, nei3dLookup]);
  const icon = (raw: string, size = 28) => {
    const style = lookup.resolve(raw, { surface: 'diagnostics', preferredSize: 32 })?.style;
    return <span className="resource-icon-shell" style={{ width: size, height: size }}><ItemSprite
      atlasStyle={style ? { ...style, width: 32, height: 32, transform: `scale(${size / 32})`, transformOrigin: 'center', imageRendering: 'pixelated' } : undefined}
      atlasClassName="resource-atlas-icon" alt="" fallback={<span className="resource-icon-fallback" aria-hidden="true">▫</span>} /></span>;
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError('');
    const timer = window.setTimeout(() => {
      void listResources(serverId, { q: query.trim(), mod, tag, domain, family, stage: stageFilter, offset, limit: PAGE_SIZE }, controller.signal)
        .then(value => {
          if (controller.signal.aborted) return;
          if (offset > 0 && offset >= value.total) {
            setOffset(Math.max(0, Math.floor((value.total - 1) / PAGE_SIZE) * PAGE_SIZE));
            return;
          }
          setResult(value);
          // Keep the selected item only if it is still on the page. A similar-item
          // selection stays until a filter/page changes or refresh is requested.
          setSelected(prev => value.items.some(item => item.raw === prev) ? prev : value.items[0]?.raw ?? null);
        })
        .catch(reason => {
          if (!controller.signal.aborted) { setResult(null); setSelected(null); setListError(errorMessage(reason)); }
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 180 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [serverId, query, mod, tag, domain, family, stageFilter, offset, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setProfile(null); setProfileError(''); setEditing(false);
    if (!selected) return () => controller.abort();
    void readResourceProfile(serverId, selected, controller.signal).then(data => {
      if (!controller.signal.aborted) setProfile(data);
    }).catch(reason => { if (!controller.signal.aborted) setProfileError(errorMessage(reason)); });
    return () => controller.abort();
  }, [serverId, selected, profileRevision]);

  useEffect(() => {
    const controller = new AbortController();
    setSimilar(null); setSimilarError('');
    if (!selected) return () => controller.abort();
    setSimilarLoading(true);
    void readSimilarResources(serverId, selected, 8, controller.signal, similarMode).then(data => {
      if (!controller.signal.aborted) setSimilar(data);
    }).catch(reason => { if (!controller.signal.aborted) setSimilarError(errorMessage(reason)); })
      .finally(() => { if (!controller.signal.aborted) setSimilarLoading(false); });
    return () => controller.abort();
  }, [serverId, selected, profileRevision, similarMode]);

  const refreshCoverage = useCallback(async (manual = false) => {
    if (loading || editing || stageRequest.current || coverageRequest.current) return;
    const controller = new AbortController();
    coverageRequest.current = controller;
    setCoverageRefreshing(true);
    try {
      const next = await listResources(serverId,{q:query.trim(),mod,tag,domain,family,stage:stageFilter,offset,limit:PAGE_SIZE},controller.signal);
      let updated: ResourceProfile|null = null;
      if (selected && (manual || next.coverage.enrichment?.status === 'complete')) {
        // Keep the existing card rendered, even if it is a similar item not
        // present on this page. Only replace it when the new card is ready.
        updated = await readResourceProfile(serverId,selected,controller.signal).catch(()=>null);
      }
      if (!controller.signal.aborted) {
        setResult(next);
        if (updated?.item.raw === selected) setProfile(updated);
      }
    } catch { /* transient refresh must not replace the usable list/card */ }
    finally {
      if (coverageRequest.current === controller) {
        coverageRequest.current = null;
        setCoverageRefreshing(false);
      }
    }
  },[serverId,query,mod,tag,domain,family,stageFilter,offset,selected,loading,editing]);

  useEffect(()=>{setCoverageRefreshing(false);return()=>{coverageRequest.current?.abort();coverageRequest.current=null;};},[refreshCoverage]);
  useEffect(() => {
    const status = result?.coverage.enrichment?.status;
    if ((status !== 'pending' && status !== 'running' && status !== 'error') || loading || editing) return;
    let last = Date.now();
    const tick = () => {
      if (document.visibilityState === 'visible' && Date.now()-last>=30_000) {
        last=Date.now(); void refreshCoverage();
      }
    };
    const timer = window.setInterval(tick,30_000);
    document.addEventListener('visibilitychange',tick);
    return () => {window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  }, [result?.coverage.enrichment?.status, loading, editing, refreshCoverage]);

  const resetFilters = () => { setOffset(0); setMod(''); setDomain(''); setFamily(''); setTag(''); setStage(''); setQuery(''); setSelected(null); setProfile(null); };
  const filterChange = (setter: (value: string) => void, value: string) => {
    setOffset(0); setter(value); setEditing(false);
  };
  const filterAllByColor = (tag: string) => {
    setQuery(''); setMod(''); setDomain(''); setFamily(''); setStage(''); setOffset(0); setTag(tag); setEditing(false);
  };
  const choose = (raw: string) => {
    setSelected(raw); if (raw !== selected) setProfile(null);
    if (window.innerWidth <= 760) window.requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' as ScrollBehavior }));
  };
  const changeStage = async (raw: string, progression: ResourceProgression | undefined, next: Exclude<ResourceStage,0> | null) => {
    if (!canEdit || stageRequest.current || progression?.revision === undefined || !Number.isInteger(progression.revision)) return;
    const controller = new AbortController();
    stageRequest.current = controller;
    coverageRequest.current?.abort(); coverageRequest.current = null;
    setCoverageRefreshing(false); setStageSaving(true); setStageError('');
    try {
      const updated = await updateResourceProgression(serverId, {raw, expected_revision: progression.revision, stage:next}, controller.signal);
      if (controller.signal.aborted) return;
      setProfile(prev=>prev?.item.raw === raw ? updated : prev);
      setRevision(n=>n+1); setProfileRevision(n=>n+1);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setStageError(errorMessage(reason));
        if (reason instanceof ApiConflictError) { setRevision(n=>n+1); setProfileRevision(n=>n+1); }
      }
    } finally {
      if (stageRequest.current === controller) {stageRequest.current=null; if (!controller.signal.aborted) setStageSaving(false);}
    }
  };
  const availableMods = (result?.mods ?? []).filter(facet => (!domain || (facet.domain ?? 'unknown') === domain) && (!family || (facet.family ?? 'unknown') === family));
  const groupedMods = new Map<string, ResourceModFacet[]>();
  for (const facet of availableMods) {
    const key = facet.domain || 'unknown';
    const group = groupedMods.get(key) || [];
    group.push(facet);
    groupedMods.set(key, group);
  }
  const availableFamilies = (result?.families ?? []).filter(facet => !domain || result?.mods.some(m => (m.domain ?? 'unknown') === domain && (m.family ?? 'unknown') === facet.id));
  const readyProfile = selected && profile?.item.raw === selected ? profile : null;
  const price = readyProfile ? priceText(readyProfile.local.price) : null;

  return <section className="resource-catalog" aria-label="База предметов">
    <header className="resource-header">
      <div><h1>🧩 База ресурсов</h1><p>Предметы, цены и свойства для создания крафтов · {serverId}</p></div>
      <div className="resource-header-actions">
        {canManagePrices && onOpenPrices && <button className="resource-quiet" onClick={onOpenPrices} type="button">💰 Мин. цены</button>}
        {onArchive && <button className="resource-quiet" type="button" onClick={onArchive}>🗄️ Архив production</button>}
      </div>
    </header>
    {result && <div className="resource-coverage"><span>📦 {number(result.coverage.catalog_items)} предметов</span><span>🏷️ {number(result.coverage.tagged_items)} с ярлыками (вкл. моды)</span><span>Цены сервера · по рецептам сайта</span>{result.coverage.fields?.research!==undefined&&<span>📚 С источниками: {number(result.coverage.fields.research)} / {number(result.coverage.catalog_items)}</span>}
      {result.coverage.enrichment && <span className="resource-enrichment-progress" title="Анализ текущего визуального источника выполняется в фоне, не определяет физический материал или редкость.">
        🎨 {result.coverage.enrichment.source==='nei3d'?'Анализ 3D NEI': 'Анализ иконок'}{result.coverage.enrichment.status==='complete'?' завершён':result.coverage.enrichment.status==='error'?' частично недоступен':''} · {number(result.coverage.enrichment.processed)} / {number(result.coverage.enrichment.total)}
      </span>}
      {(result.coverage.fields || result.coverage.enrichment) && <details className="resource-coverage-details">
        <summary>Покрытие свойств</summary>
        <div>{Object.entries(result.coverage.fields ?? {}).map(([field,count]) => <span key={field}>{propertyNames[field] || field}: <b>{number(count)} / {number(result.coverage.catalog_items)}</b></span>)}
          {result.coverage.enrichment?.observed!==undefined&&<span>Измеренные варианты: <b>{number(result.coverage.enrichment.observed)}</b></span>}
          {result.coverage.enrichment?.six_faces!==undefined&&<span>6 направлений: <b>{number(result.coverage.enrichment.six_faces)}</b></span>}
          {result.coverage.enrichment?.unobserved!==undefined&&<span>Без палитры: <b>{number(result.coverage.enrichment.unobserved)}</b></span>}
          {result.coverage.enrichment?.fallback!==undefined&&<span>Приближённые иконки: <b>{number(result.coverage.enrichment.fallback)}</b></span>}
          <button type="button" className="resource-quiet" disabled={loading||editing||coverageRefreshing} onClick={()=>void refreshCoverage(true)}>↻ Обновить сведения</button></div>
      </details>}
    </div>}
    {stageError && <p className="resource-muted resource-error" role="alert">{stageError}</p>}
    <div className="resource-toolbar">
      <input aria-label="Поиск предметов" placeholder="🔎 Название или ID" value={query} onChange={event => filterChange(setQuery, event.target.value)} />
      <select aria-label="Направление" value={domain} onChange={event => {
        setFamily(''); setMod(''); filterChange(setDomain, event.target.value);
      }}>
        <option value="">Все направления</option>
        {domain && !result?.domains?.some(facet => facet.id === domain) && <option value={domain}>{modDomainLabel(domain)}</option>}
        {result?.domains?.map(facet => <option key={facet.id} value={facet.id}>{modDomainLabel(facet.id)} ({facet.count})</option>)}
      </select>
      <select aria-label="Семейство модов" value={family} onChange={event => {
        setMod(''); filterChange(setFamily, event.target.value);
      }}>
        <option value="">Все семейства</option>
        {family && !availableFamilies.some(facet => facet.id === family) && <option value={family}>{modFamilyLabel(family)}</option>}
        {availableFamilies.map(facet => <option key={facet.id} value={facet.id}>{modFamilyLabel(facet.id)} ({facet.count})</option>)}
      </select>
      <select aria-label="Мод" value={mod} onChange={event => filterChange(setMod, event.target.value)}>
        <option value="">Все моды</option>
        {mod && !availableMods.some(facet => facet.id === mod) && <option value={mod}>{mod}</option>}
        {[...groupedMods].map(([group, facets]) => <optgroup key={group} label={modDomainLabel(group)}>
          {facets.map(facet => <option key={facet.id} value={facet.id} title={facet.family ? modFamilyLabel(facet.family) : undefined}>{facet.id} ({facet.count})</option>)}
        </optgroup>)}
      </select>
      <select aria-label="Ярлык" value={tag} onChange={event => filterChange(setTag, event.target.value)}>
        <option value="">Все ярлыки</option>
        {tag && !result?.tags.some(facet => facet.id === tag) && <option value={tag}>{semanticTag(tag)}</option>}
        {result?.tags.map(facet => <option key={facet.id} value={facet.id}>{semanticTag(facet.id)} ({facet.count})</option>)}
      </select>
      <select aria-label="Этап развития" value={stage} onChange={event => filterChange(setStage, event.target.value)}>
        <option value="">Все этапы</option>
        {STAGES.map(value => {const count = result?.progression_counts?.[`${value}`]; return <option key={value} value={value}>{value ? `${value}. ${STAGE_LABELS[value]}` : STAGE_LABELS[0]}{count !== undefined ? ` (${number(count)})` : ''}</option>;})}
      </select>
      {(query || mod || tag || domain || family || stage) && <button type="button" className="resource-quiet" onClick={resetFilters}>Сбросить</button>}
    </div>

    {listError ? <div className="resource-empty resource-error" role="alert">
      <strong>База временно недоступна</strong><p>{listError}</p><button className="resource-quiet" type="button" onClick={() => setRevision(n => n + 1)}>↻ Повторить</button>
    </div> : <div className="resource-layout">
      <div className="resource-list-panel">
        <header><span>{loading ? 'Загрузка…' : result ? `Найдено: ${number(result.total)}` : ''}</span>
          {result && result.total > PAGE_SIZE && !loading && <span>{offset + 1}–{Math.min(offset + PAGE_SIZE, result.total)}</span>}</header>
        <div className="resource-list" aria-busy={loading}>
          {!loading && result?.items.map(item => <div key={item.raw} className={`resource-row-shell${selected===item.raw ? ' selected' : ''}`}>
            <button className="resource-row" type="button" aria-pressed={selected === item.raw} onClick={() => choose(item.raw)}>
              {icon(item.raw)}<span className="resource-row-copy"><strong>{item.name || item.display_ru || item.display_en || item.raw}</strong><small>{item.raw}</small></span><span className="resource-row-mod">{item.mod}</span>
            </button>
            <ResourceStageBadge progression={item.progression} itemName={item.name} disabled={stageSaving} onChange={canEdit ? next=>void changeStage(item.raw,item.progression,next) : undefined}/>
          </div>)}
          {!loading && result?.items.length === 0 && <p className="resource-empty">{query || mod || tag || domain || family || stage ? 'По этому запросу ничего не найдено.' : 'На сервере нет опубликованных предметов в текущем источнике.'}</p>}
        </div>
        {result && result.total > PAGE_SIZE && <footer><button className="resource-quiet" type="button" aria-label="Предыдущая страница" disabled={loading || offset === 0} onClick={() => { setSelected(null); setOffset(n => Math.max(0, n - PAGE_SIZE)); }}>‹</button>
          <span>{Math.floor(offset / PAGE_SIZE) + 1} / {Math.ceil(result.total / PAGE_SIZE)}</span>
          <button className="resource-quiet" type="button" aria-label="Следующая страница" disabled={loading || offset + PAGE_SIZE >= result.total} onClick={() => { setSelected(null); setOffset(n => n + PAGE_SIZE); }}>›</button></footer>}
      </div>

      <aside className="resource-detail" ref={detailRef} aria-label="Карточка предмета">
        {profileError ? <div className="resource-empty resource-error" role="alert"><strong>Не удалось открыть карточку</strong><p>{profileError}</p><button type="button" className="resource-quiet" onClick={() => setProfileRevision(n => n + 1)}>↻ Повторить</button></div>
          : !readyProfile ? <p className="resource-empty">{selected ? 'Загрузка карточки…' : 'Выберите предмет из списка.'}</p> : <>
          <header className="resource-detail-head">
            {icon(readyProfile.item.raw, 48)}
            <div className="resource-title"><h2>{readyProfile.item.name}</h2><code>{readyProfile.item.raw}</code><span>{readyProfile.item.mod} · Meta: {readyProfile.item.meta}</span></div>
            {canEdit && <button className="resource-quiet" onClick={() => setEditing(true)} type="button">✏️ Изменить</button>}
          </header>
          <ModClassification profile={readyProfile.item.mod_profile} onDomain={id => { setFamily(''); setMod(''); filterChange(setDomain, id); }} onFamily={id => { setDomain(''); setMod(''); filterChange(setFamily, id); }} />
          <div className="resource-detail-grid">
            <section className="resource-card">
              <h3>🧠 Назначение</h3><p className="resource-description">{textOrUnknown(readyProfile.global.purpose)}</p>
              {readyProfile.global.research ? <details className="resource-research"><summary>📚 {readyProfile.global.provenance.purpose==='manual annotation'?'Ручное описание · сведения из источников':readyProfile.global.research.scope==='upstream_reference'?'Справка из документации':'Назначение проверено по источникам'} · {readyProfile.global.research.scope==='cubix'?'CubixWorld':readyProfile.global.research.scope==='upstream_reference'?'версия не подтверждена':'мод 1.7.10'}</summary>
                {readyProfile.global.provenance.purpose==='manual annotation'&&<p>{readyProfile.global.research.purpose}</p>}
                <small>{readyProfile.global.research.scope==='cubix'?'Сведения из материалов CubixWorld.':readyProfile.global.research.scope==='upstream_reference'?'Документация исходного мода; версия или порт HiTech не подтверждены.':'Документация мода 1.7.10; настройки HiTech могут отличаться.'}</small>
                <div>{readyProfile.global.research.sources.map((url,i)=><a key={url} href={url} target="_blank" rel="noopener noreferrer" title={url}>Источник {i+1} ↗</a>)}</div>
              </details> : <small className="resource-muted">{readyProfile.global.provenance.purpose==='manual annotation'?'Ручное описание':readyProfile.global.provenance.purpose==='indexed_recipe_graph'?'По наблюдаемым рецептам сайта · не интернет-источник':readyProfile.global.purpose?'По названию и классификации · ещё не проверено по документации':'Нет подтверждённого описания'}</small>}
              <div className="resource-tags">{readyProfile.global.tags.length ? readyProfile.global.tags.map(label => <button type="button" className="resource-tag" key={label} title={label} onClick={() => filterChange(setTag, label)}>#{semanticTag(label)}</button>) : <span className="resource-muted">Ярлыки не указаны</span>}</div>
              <div className="resource-fields">
                <DetailField name="Категория" value={textOrUnknown(readyProfile.global.category ? semanticLabel(readyProfile.global.category) : null)} source={readyProfile.global.provenance.category}/>
                <DetailField name="Роли" value={arrayOrUnknown(readyProfile.global.roles)} source={readyProfile.global.provenance.roles}/>
                <DetailField name="Материал" value={textOrUnknown(readyProfile.global.material ? semanticLabel(readyProfile.global.material) : null)} source={readyProfile.global.provenance.material}/>
                <DetailField name="Форма" value={textOrUnknown(readyProfile.global.form ? semanticLabel(readyProfile.global.form) : null)} source={readyProfile.global.provenance.form}/>
                {!!readyProfile.global.colors.length && <DetailField name="Цвет · сведения" value={arrayOrUnknown(readyProfile.global.colors)} source={readyProfile.global.provenance.colors}/>}
                <DetailField name="Редкость" value={textOrUnknown(readyProfile.global.rarity)} source={readyProfile.global.provenance.rarity}/>
              </div>
              <ResourceProgressionDetails progression={readyProfile.global.progression} itemName={`${readyProfile.item.name} (карточка)`} disabled={stageSaving} onChange={canEdit ? next=>void changeStage(readyProfile.item.raw,readyProfile.global.progression,next) : undefined}/>
              {readyProfile.global.accessibility && <div className="resource-accessibility" title="Оценка только по рецептам, индексированным на сайте. Это не редкость, цена или доступность на игровом сервере.">
                <strong>🧭 Доступность по рецептам сайта</strong><span>{accessibilityNames[readyProfile.global.accessibility.tier] || 'Неизвестно'}</span><small>Не показатель редкости.</small>
              </div>}
              <ResourceColorPalette appearance={readyProfile.global.appearance} onFilter={filterAllByColor} modelStatus={result?.coverage.enrichment?.source==='nei3d'?result.coverage.enrichment.status:undefined}/>
              {!!readyProfile.global.vector && Object.keys(readyProfile.global.vector).length > 0 && <details className="resource-vector">
                <summary title="Координаты разреженного смыслового вектора; цена не входит в вектор; известная или ручная редкость имеет низкий вес.">🧬 Смысловой вектор · {Object.keys(readyProfile.global.vector).length}</summary>
                <div>{Object.entries(readyProfile.global.vector).map(([label, coordinate]) => <span key={label} title={label}>{semanticTag(label)} <b>{coordinate.toFixed(2)}</b></span>)}</div>
              </details>}
              {readyProfile.item.ore_groups?.length > 0 && <div className="resource-ore"><strong>OreDict</strong><span>{readyProfile.item.ore_groups.join(', ')}</span></div>}
            </section>
            <section className="resource-card">
              <h3>💰 Цена и рецепты</h3><p className="resource-muted" title="Рецепты из файлов .zs, загруженных на сайт. Отсутствие не исключает крафты самого мода или машин.">По рецептам сайта · не весь игровой реестр</p>
              <div className="resource-price"><span>{price?.label}</span><strong>{price?.value}</strong>{readyProfile.local.price.status === 'manual' && <small>Цена игрового сервера не изменена.</small>}</div>
              {readyProfile.local.server_snapshot && <div className="resource-ore" title={readyProfile.local.server_snapshot.match_scope || 'Зарегистрированный результат, состав и NBT не сравниваются'}>
                <strong>📡 Снимок игры</strong><span>{readyProfile.local.server_snapshot.unavailable ? 'Снимок недоступен' : readyProfile.local.server_snapshot.sources?.length ? (readyProfile.local.server_snapshot.total === null ? 'Точный выход не определён' : `Регистраций выхода на сервере: ${number(readyProfile.local.server_snapshot.total)}`) : 'Синхронизация пока не опубликована'}</span>
              </div>}
              <RecipeExamples title="🛠️ Получение" count={readyProfile.local.recipe_counts.produced} recipes={readyProfile.local.produced_by} onOpenRecipe={onOpenRecipe}/>
              <RecipeExamples title="🔧 Использование" count={readyProfile.local.recipe_counts.used} recipes={readyProfile.local.used_in} onOpenRecipe={onOpenRecipe}/>
              {!!readyProfile.local.usage_by_mod?.length && <div className="resource-ore"><strong title="По модам результата индексируемых крафтов, не зависимости между модами">🔗 Используется в модах</strong><span>{readyProfile.local.usage_by_mod.slice(0,5).map(x=>`${x.mod} (${number(x.count)})`).join(' · ')}</span></div>}
              <h3 className="resource-notes-title">📝 Заметка сервера</h3>{readyProfile.local.notes ? <p className="resource-description">{readyProfile.local.notes}</p> : <p className="resource-muted">Нет заметки</p>}
            </section>
            <section className="resource-card resource-similar">
              <h3 title="Сходство по взвешенным ярлыкам, а не гарантия взаимозаменяемости">🔎 Похожие ресурсы</h3>
              <div className="resource-similarity-toggle" role="group" aria-label="Режим сходства">
                <button type="button" className="resource-quiet" aria-pressed={similarMode==='semantic'} onClick={()=>setSimilarMode('semantic')}>По смыслу</button>
                <button type="button" className="resource-quiet" aria-pressed={similarMode==='visual'} onClick={()=>setSimilarMode('visual')}>🎨 По цвету</button>
              </div>
              {similarLoading ? <p className="resource-muted">Поиск похожих…</p> : similarError ? <p className="resource-muted">Не удалось загрузить похожие</p> : similar?.items.length ? <div className="resource-similar-list">
                {similar.items.map(item => <div key={item.raw} className="resource-row-shell">
                  <button className="resource-row" type="button" onClick={() => choose(item.raw)}>{icon(item.raw, 24)}<span className="resource-row-copy"><strong>{item.name}</strong><small>{similarMode==='visual'&&Number.isFinite(item.score)?`≈ ${Math.round(item.score*100)}% · `:''}{item.shared_tags.map(semanticTag).join(', ') || item.raw}</small></span></button>
                  <ResourceStageBadge progression={item.progression} itemName={`${item.name} (похожие)`} disabled={stageSaving} onChange={canEdit ? next=>void changeStage(item.raw,item.progression,next) : undefined}/>
                </div>)}</div> : <p className="resource-muted">{similarMode==='visual'?'Нет совпадений по доступным палитрам иконок.':'Нет смысловых совпадений. Общий мод или цвет сами по себе не подтверждают сходство.'}</p>}
            </section>
          </div>
          {editing && canEdit && <ResourceAnnotationDialog key={readyProfile.item.raw} serverId={serverId} profile={readyProfile}
            onClose={() => setEditing(false)} onReload={() => { setEditing(false); setProfileRevision(n => n + 1); }}
            onSaved={updated => { if (updated.item.raw === selected) { setProfile(updated); setRevision(n => n + 1); setProfileRevision(n => n + 1); } }}/>}
        </>}
      </aside>
    </div>}
  </section>;
}
