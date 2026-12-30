import {useNei3DSource} from '../../services/atlas/Nei3DSourceProvider';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import {
  bootstrapItemIntelligence,
  catalogBootstrapPending,
  getBasicEnrichmentStatus,
  getItemCatalog,
  getItemIntelligenceEvidence,
  getItemIntelligenceMetrics,
  getItemIntelligenceMods,
  getItemIntelligencePassport,
  getItemIntelligenceSchema,
  getItemIntelligenceSummary,
  getItemPanelAtlas,
  getAtlasV2Index,
  getModIconAtlasManifest,
  getItemPriceHistory,
  runBasicEnrichmentBatch,
  searchItemIntelligence,
  startBasicEnrichment,
  updateItemIntelligence,
  type BasicEnrichmentRun,
  type ItemIntelligenceMod,
  type ItemIntelligenceRecord,
  type ItemIntelligenceSummary,
  type ItemPriceHistoryEntry,
  type PassportField,
  type PassportGroup
} from '../../services/api';
import type { ModIconAtlasManifest } from '../../types';
import { createAtlasLookup, hasBackendZipRegistry } from '../../services/atlas/atlasLookup';
import { buildModIconCandidates } from '../../services/atlas/modIconMatching';
import type { AtlasV2Index } from '../../services/atlas/types';
import { ItemSprite } from '../icons/ItemSprite';
import { PriceImportDialog } from './PriceImportDialog';
import './ItemDatabasePage.css';
import { ResourceCatalogPage } from './ResourceCatalogPage';
import { setSpecialWorkspace } from '../../app/specialWorkspace';

function displayValue(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  return String(value);
}
function inputValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  return value === null || value === undefined ? '' : String(value);
}
function parseValue(raw: string, type: PassportField[2]): unknown {
  if (type === 'list') return raw.split(',').map((v) => v.trim()).filter(Boolean);
  if (type === 'number') return raw.trim() === '' ? null : Number(raw);
  return raw;
}
function priceHistoryLabel(entry: ItemPriceHistoryEntry): string {
  if (entry.sale_restricted) return 'Продажа запрещена';
  if (entry.change_type === 'sale_allowed') return `Продажа снова разрешена · ${entry.price ?? entry.raw_price}`;
  if (entry.change_type === 'initial') return `Начальная цена · ${entry.price ?? entry.raw_price}`;
  return `${entry.previous_raw_price ?? '—'} → ${entry.price ?? entry.raw_price}`;
}

const EMPTY_SUMMARY: ItemIntelligenceSummary = {
  items_total: 0, items_ready: 0, items_needs_review: 0,
  sources_total: 0, evidence_total: 0, mods_total: 0, average_completion: 0
};
const PAGE_SIZE = 250;

const CORE_GROUP: PassportGroup = {
  key: 'core', label: 'Основные данные', fields: [
    ['display_ru', 'Название RU', 'text'], ['display_en', 'Название EN', 'text'],
    ['description', 'Основное описание', 'textarea'], ['category', 'Категория', 'text'],
    ['tier', 'Tier', 'text'], ['rarity', 'Редкость', 'text'], ['status', 'Статус', 'text'],
    ['completion_percent', 'Готовность паспорта, %', 'number'], ['confidence', 'Общий confidence', 'number']
  ]
};

type Connector = 'passport' | 'prices' | 'evidence' | 'metrics';

export interface ItemDatabasePageProps {
  activeServerId: string;
  canEdit?: boolean;
  canManagePrices?: boolean;
  canUseArchive?: boolean;
}

type LoadIndexOptions = {
  preserveSelection?: boolean;
};

function itemDatabaseIndexKey(serverId: string, query: string, modFilter: string): string {
  return `${serverId}\u0000${query}\u0000${modFilter}`;
}

export function ItemDatabasePage({ activeServerId, canEdit, canManagePrices, canUseArchive=true }: ItemDatabasePageProps) {
  const [archive, setArchive] = useState(false);
  return archive && canUseArchive
    ? <CatalogView key="archive-production" activeServerId={activeServerId} archive onSwitch={() => setArchive(false)} />
    : <ResourceCatalogPage serverId={activeServerId} canEdit={canEdit} canManagePrices={canManagePrices}
        onArchive={canUseArchive ? () => setArchive(true) : undefined} onOpenPrices={() => {
          setSpecialWorkspace(null);
          window.dispatchEvent(new CustomEvent('cubixrecipes:open-item-prices'));
        }} onOpenRecipe={uid => {
          window.dispatchEvent(new CustomEvent('cubixrecipes:open-resource-recipe', { detail: { uid, serverId: activeServerId } }));
        }} />;
}

function CatalogView({ activeServerId, archive, onSwitch }: ItemDatabasePageProps & { archive: boolean; onSwitch: () => void }) {
  const nei3dSource=useNei3DSource();
  const nei3dLookup=!archive&&nei3dSource.lookup?.serverId===activeServerId?nei3dSource.lookup:null;
  const serverId = archive ? 'production' : activeServerId;
  const [items, setItems] = useState<ItemIntelligenceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [mods, setMods] = useState<ItemIntelligenceMod[]>([]);
  const [atlas, setAtlas] = useState<Awaited<ReturnType<typeof getItemPanelAtlas>>>(null);
  const [modIconManifest, setModIconManifest] = useState<ModIconAtlasManifest | null>(null);
  const [atlasV2Index, setAtlasV2Index] = useState<AtlasV2Index | null>(null);
  const [summary, setSummary] = useState<ItemIntelligenceSummary>(EMPTY_SUMMARY);
  const [schema, setSchema] = useState<PassportGroup[]>([]);
  const [selected, setSelected] = useState<ItemIntelligenceRecord | null>(null);
  const [detail, setDetail] = useState<ItemIntelligenceRecord | null>(null);
  const [priceHistory, setPriceHistory] = useState<ItemPriceHistoryEntry[]>([]);
  const [evidence, setEvidence] = useState<unknown[]>([]);
  const [metrics, setMetrics] = useState<unknown[]>([]);
  const [connector, setConnector] = useState<Connector>('passport');
  const [query, setQuery] = useState('');
  const [modFilter, setModFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editGroup, setEditGroup] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priceImportOpen, setPriceImportOpen] = useState(false);
  const [basicRun, setBasicRun] = useState<BasicEnrichmentRun | null>(null);
  const [basicRunning, setBasicRunning] = useState(false);
  const indexRequestSequenceRef = useRef(0);
  const initialIndexKeyRef = useRef<string | null>(null);
  const detailRequestSequenceRef = useRef(0);
  const connectorRequestSequenceRef = useRef(0);
  const selectedIdRef = useRef<number | null>(null);
  const bootstrapFailureServerRef = useRef<string | null>(null);

  const loadIndex = async (offset = 0, append = false, options: LoadIndexOptions = {}) => {
    const requestSequence = ++indexRequestSequenceRef.current;
    const response = await searchItemIntelligence({
      q: query.trim(),
      modId: modFilter,
      serverId,
      limit: PAGE_SIZE,
      offset
    });
    if (requestSequence !== indexRequestSequenceRef.current) return null;
    const nextItems = response.items || [];
    setItems((current) => append ? [...current, ...nextItems] : nextItems);
    setTotal(response.total || 0);
    setHasMore(Boolean(response.has_more));
    if (!append) {
      setSelected((current) => {
        if (options.preserveSelection && current) {
          return nextItems.find((item) => item.id === current.id) ?? nextItems[0] ?? null;
        }
        return nextItems[0] ?? null;
      });
    }
    return nextItems;
  };

  useEffect(() => {
    let cancelled = false;
    const initialQuery = query.trim();
    const initialModFilter = modFilter;
    const initialIndexKey = itemDatabaseIndexKey(serverId, initialQuery, initialModFilter);
    const run = async () => {
      try {
        setLoading(true);
        setItems([]);
        setTotal(0);
        setHasMore(false);
        setSelected(null);
        setDetail(null);
        setPriceHistory([]);
        setEvidence([]);
        setMetrics([]);
        const [sum, schemaResponse, atlasResponse, modIconResponse, atlasV2Response, stageA] = await Promise.all([
          getItemIntelligenceSummary(),
          getItemIntelligenceSchema(),
          getItemPanelAtlas(activeServerId).catch(() => null),
          getModIconAtlasManifest(activeServerId).catch(() => null),
          getAtlasV2Index(activeServerId).catch(() => null),
          getBasicEnrichmentStatus(serverId).catch(() => null)
        ]);
        if (cancelled) return;
        let currentSummary = sum;
        const indexRequestSequence = ++indexRequestSequenceRef.current;
        const indexOptions = { q: initialQuery, modId: initialModFilter, serverId, limit: PAGE_SIZE, offset: 0 };
        let indexResponse = await searchItemIntelligence(indexOptions);
        const stale = () => cancelled || indexRequestSequence !== indexRequestSequenceRef.current;
        if (stale()) return;

        const emptyCatalog = indexResponse.total === 0 && !initialQuery && initialModFilter === 'all';
        if (!archive && (catalogBootstrapPending(serverId) || emptyCatalog)) {
          try {
            const catalog = await getItemCatalog(serverId);
            if (stale()) return;
            if (catalog.entries.length) {
              await bootstrapItemIntelligence(catalog.entries, serverId);
              if (stale()) return;
              [currentSummary, indexResponse] = await Promise.all([
                getItemIntelligenceSummary(), searchItemIntelligence(indexOptions)
              ]);
              if (stale()) return;
            }
          } catch (err) {
            bootstrapFailureServerRef.current = serverId;
            throw err;
          }
        }

        const modResponse = await getItemIntelligenceMods(serverId);
        if (cancelled) return;
        setSummary(currentSummary);
        setBasicRun(stageA);
        setSchema(schemaResponse.groups || []);
        setAtlas(atlasResponse);
        setModIconManifest(modIconResponse);
        setAtlasV2Index(atlasV2Response);
        setItems(indexResponse.items || []);
        setTotal(indexResponse.total || 0);
        setHasMore(Boolean(indexResponse.has_more));
        setMods(modResponse.mods || []);
        setSelected(indexResponse.items?.[0] || null);
        setError(null);
        initialIndexKeyRef.current = initialIndexKey;
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Ошибка загрузки базы предметов');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [serverId]);

  useEffect(() => {
    if (loading) return;
    if (bootstrapFailureServerRef.current === serverId) return;
    const currentIndexKey = itemDatabaseIndexKey(serverId, query.trim(), modFilter);
    if (initialIndexKeyRef.current === currentIndexKey) {
      initialIndexKeyRef.current = null;
      return;
    }
    const timer = window.setTimeout(() => {
      setSelected(null);
      setDetail(null);
      setPriceHistory([]);
      setEvidence([]);
      setMetrics([]);
      setConnector('passport');
      connectorRequestSequenceRef.current += 1;
      void loadIndex(0, false).catch((err) => setError(err instanceof Error ? err.message : 'Ошибка поиска'));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, modFilter, serverId, loading]);

  const modIconCandidatesByRaw = useMemo(() => buildModIconCandidates(modIconManifest, items.map((entry) => ({
    key: entry.registry_key,
    meta: entry.meta,
    displayRu: entry.display_ru,
    displayEn: entry.display_en,
    raw: entry.raw ?? `<${entry.registry_key}${entry.meta > 0 ? `:${entry.meta}` : ''}>`
  }))), [items, modIconManifest]);
  const backendZipRegistryReady = hasBackendZipRegistry(atlasV2Index);
  const atlasLookup = useMemo(() => createAtlasLookup({ nei3d:nei3dLookup,
    primaryAtlas: atlas,
    atlasV2Index,
    modIconManifest: backendZipRegistryReady ? null : modIconManifest,
    modIconCandidatesByRaw: backendZipRegistryReady ? undefined : modIconCandidatesByRaw
  }), [atlas, atlasV2Index, backendZipRegistryReady, modIconCandidatesByRaw, modIconManifest, nei3dLookup]);

  const atlasStyle = (entry: ItemIntelligenceRecord, size: number): CSSProperties | undefined => {
    const raw = entry.raw ?? `<${entry.registry_key}${entry.meta > 0 ? `:${entry.meta}` : ''}>`;
    const resolved = atlasLookup.resolve(raw, { surface: 'diagnostics', preferredSize: size >= 128 ? 256 : 32 });
    if (!resolved?.style) return undefined;
    const scale = size / 32;
    return {
      ...resolved.style,
      width: 32,
      height: 32,
      transform: scale === 1 ? undefined : `scale(${scale})`,
      transformOrigin: 'center',
      imageRendering: 'pixelated'
    };
  };

  const itemVisual = (entry: ItemIntelligenceRecord, size: number) => {
    const style = atlasStyle(entry, size);
    if (style) return <ItemSprite atlasStyle={style} atlasClassName="item-db-atlas-icon" alt="" />;
    if (entry.icon_url) return <ItemSprite imageUrl={entry.icon_url} imageClassName="item-db-icon" alt="" loading="lazy" />;
    return <span className="item-db-icon-missing">?</span>;
  };

  useEffect(() => {
    const requestSequence = ++detailRequestSequenceRef.current;
    connectorRequestSequenceRef.current += 1;
    const selectedId = selected?.id ?? null;
    selectedIdRef.current = selectedId;
    setEditGroup(null); setDraft({}); setPriceHistory([]); setEvidence([]); setMetrics([]); setConnector('passport');
    setDetail(null);
    if (!selectedId) {
      setDetailLoading(false);
      return undefined;
    }
    setDetailLoading(true);
    getItemIntelligencePassport(selectedId)
      .then((value) => {
        if (requestSequence === detailRequestSequenceRef.current) setDetail(value);
      })
      .catch(() => {
        if (requestSequence === detailRequestSequenceRef.current) setDetail(selected);
      })
      .finally(() => {
        if (requestSequence === detailRequestSequenceRef.current) setDetailLoading(false);
      });
    return undefined;
  }, [selected?.id]);

  const openConnector = async (next: Connector) => {
    const selectedId = selected?.id;
    if (!selectedId) return;
    const requestSequence = ++connectorRequestSequenceRef.current;
    setConnector(next);
    if (next === 'passport') return;
    if (next === 'prices' && priceHistory.length) return;
    if (next === 'evidence' && evidence.length) return;
    if (next === 'metrics' && metrics.length) return;

    try {
      if (next === 'prices') {
        const response = await getItemPriceHistory(selectedId, 100);
        if (requestSequence === connectorRequestSequenceRef.current && selectedIdRef.current === selectedId) {
          setPriceHistory(response.history || []);
        }
      } else if (next === 'evidence') {
        const response = await getItemIntelligenceEvidence(selectedId, 100, 0);
        if (requestSequence === connectorRequestSequenceRef.current && selectedIdRef.current === selectedId) {
          setEvidence(response.items || []);
        }
      } else if (next === 'metrics') {
        const response = await getItemIntelligenceMetrics(selectedId);
        if (requestSequence === connectorRequestSequenceRef.current && selectedIdRef.current === selectedId) {
          setMetrics(response.metrics || []);
        }
      }
    } catch {
      if (requestSequence !== connectorRequestSequenceRef.current || selectedIdRef.current !== selectedId) return;
      if (next === 'prices') setPriceHistory([]);
      if (next === 'evidence') setEvidence([]);
      if (next === 'metrics') setMetrics([]);
    }
  };

  const runStageA = async () => {
    if (basicRunning) return;
    setBasicRunning(true);
    setError(null);
    try {
      let run = await startBasicEnrichment(serverId, false);
      setBasicRun(run);
      while (run.status === 'running') {
        run = await runBasicEnrichmentBatch(serverId, 500);
        setBasicRun(run);
        if (run.processed_items % 2500 === 0 || run.status === 'completed') {
          setSummary(await getItemIntelligenceSummary());
        }
      }
      await loadIndex(0, false, { preserveSelection: true });
      const selectedId = selectedIdRef.current;
      if (selectedId) {
        const refreshedDetail = await getItemIntelligencePassport(selectedId).catch(() => null);
        if (refreshedDetail && selectedIdRef.current === selectedId) setDetail(refreshedDetail);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка Stage A');
    } finally {
      setBasicRunning(false);
    }
  };

  const groups = useMemo(() => [CORE_GROUP, ...schema], [schema]);
  const fieldValue = (groupKey: string, fieldKey: string): unknown => {
    if (groupKey === 'core') return (detail as Record<string, unknown> | null)?.[fieldKey];
    return detail?.passport?.[fieldKey];
  };
  const startEdit = (group: PassportGroup) => {
    const next: Record<string, string> = {};
    group.fields.forEach(([key]) => { next[key] = inputValue(fieldValue(group.key, key)); });
    setDraft(next); setEditGroup(group.key);
  };
  const saveGroup = async (group: PassportGroup) => {
    if (!detail?.id) return;
    const detailId = detail.id;
    const values: Record<string, unknown> = {};
    group.fields.forEach(([key, , type]) => { values[key] = parseValue(draft[key] ?? '', type); });
    setSaving(true);
    try {
      const updated = await updateItemIntelligence(detail.id, group.key === 'core' ? values : { passport: values });
      const refreshed = await getItemIntelligencePassport(detail.id).catch(() => updated);
      if (selectedIdRef.current !== detailId) return;
      setDetail(refreshed);
      setItems((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setEditGroup(null); setDraft({});
      setSummary(await getItemIntelligenceSummary());
    } catch (err) {
      if (selectedIdRef.current === detailId) {
        setError(err instanceof Error ? err.message : 'Не удалось сохранить группу паспорта');
      }
    } finally { setSaving(false); }
  };

  const refreshAfterPriceImport = async () => {
    setSummary(await getItemIntelligenceSummary());
    const selectedId = selected?.id ?? null;
    await loadIndex(0, false, { preserveSelection: true });
    if (selectedId && selectedIdRef.current === selectedId) {
      const refreshedDetail = await getItemIntelligencePassport(selectedId).catch(() => null);
      if (refreshedDetail && selectedIdRef.current === selectedId) setDetail(refreshedDetail);
      if (connector === 'prices') {
        const historyResponse = await getItemPriceHistory(selectedId, 100).catch(() => null);
        if (historyResponse && selectedIdRef.current === selectedId) setPriceHistory(historyResponse.history || []);
      }
    }
  };

  return <section className="item-db-page" aria-label="База предметов">
    <header className="item-db-header">
      <div><div className="item-db-eyebrow">CubixWorld Item Intelligence · {serverId}</div><h1>{archive ? '🗄️ Архив production' : 'База предметов'}</h1></div>
      <div className="item-db-header-actions">
        {(archive || activeServerId !== 'production') && <button type="button" className="ghost-button"
          disabled={!archive && (loading || saving || basicRunning || !!editGroup)} onClick={onSwitch}>
          {archive ? 'Вернуться в базу ресурсов' : 'Архив production'}
        </button>}
        {archive ? <span>Только чтение</span> : <>
        <button type="button" className="ghost-button" disabled={basicRunning || loading || !!bootstrapFailureServerRef.current} onClick={() => void runStageA()}>{basicRunning ? 'Stage A…' : basicRun?.status === 'completed' ? '↻ Stage A' : '▶ Stage A'}</button>
        <button type="button" className="ghost-button" disabled={loading || !!bootstrapFailureServerRef.current} onClick={() => setPriceImportOpen(true)}>↑ Загрузить цены</button>
        </>}
        <div className="item-db-counter">{error ? 'Недоступен' : loading ? '…' : `${items.length} / ${total}`}</div>
      </div>
    </header>

    {!error && !loading && <div className="item-db-status-row compact">
      <span className="item-db-status-chip">DB: {summary.items_total ? 'online' : 'пустая'}</span>
      <span className="item-db-status-chip">Все серверы: {summary.items_total}</span>
      <span className="item-db-status-chip">Источники: {summary.sources_total}</span>
      <span className="item-db-status-chip">Evidence: {summary.evidence_total}</span>
      <span className="item-db-status-chip">Средняя готовность: {summary.average_completion}%</span>
      <span className="item-db-status-chip">Stage A: {basicRun?.status ?? 'not_started'} {basicRun?.total_items ? `${basicRun.processed_items}/${basicRun.total_items} · ${basicRun.progress_percent}%` : ''}</span>
      <span className="item-db-status-chip">Lazy API: ON</span>
    </div>}

    <div className="item-db-toolbar">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по серверу…" />
      <select value={modFilter} onChange={(e) => setModFilter(e.target.value)}><option value="all">Все моды</option>{mods.map((m) => <option key={m.mod_id} value={m.mod_id}>{m.mod_id} ({m.count})</option>)}</select>
    </div>

    {error ? <div className="item-db-state item-db-error">{error}</div> : null}
    {loading ? <div className="item-db-state">Загрузка лёгкого индекса…</div> : <div className="item-db-layout">
      <div className="item-db-list">
        {items.map((entry) => <button key={entry.id} className={`item-db-row ${selected?.id === entry.id ? 'active' : ''}`} onClick={() => setSelected(entry)}>
          <div className="item-db-icon-shell">{itemVisual(entry, 30)}</div>
          <div className="item-db-row-copy"><strong>{entry.display_ru || entry.display_en || entry.registry_key}</strong><span>{entry.registry_key}:{entry.meta} · {entry.completion_percent ?? 0}%</span></div>
          <span className="item-db-mod">{entry.mod_id || 'unknown'}</span>
        </button>)}
        {hasMore ? <button className="ghost-button" disabled={loadingMore} onClick={async () => { setLoadingMore(true); try { await loadIndex(items.length, true); } finally { setLoadingMore(false); } }}>{loadingMore ? 'Загрузка…' : `Показать ещё (${items.length}/${total})`}</button> : null}
      </div>

      <aside className="item-db-detail passport-compact">
        {selected ? <>
          <div className="passport-head"><div className="item-db-icon-shell item-db-icon-large">{itemVisual(selected, 46)}</div><div className="passport-title"><span>{selected.mod_id || 'unknown'}</span><h2>{selected.display_ru || selected.display_en || selected.registry_key}</h2><small>{selected.registry_key}:{selected.meta} · Intelligence #{selected.id}</small></div></div>
          <div className="passport-techline"><span>Статус: {selected.status}</span><span>Готовность: {selected.completion_percent}%</span><span>Детали загружаются только по клику</span></div>

          <div className="item-db-status-row compact">
            <button className={`item-db-status-chip ${connector === 'passport' ? 'active' : ''}`} onClick={() => void openConnector('passport')}>Паспорт</button>
            <button className={`item-db-status-chip ${connector === 'prices' ? 'active' : ''}`} onClick={() => void openConnector('prices')}>История цен</button>
            <button className={`item-db-status-chip ${connector === 'evidence' ? 'active' : ''}`} onClick={() => void openConnector('evidence')}>Источники / Evidence</button>
            <button className={`item-db-status-chip ${connector === 'metrics' ? 'active' : ''}`} onClick={() => void openConnector('metrics')}>Метрики</button>
          </div>

          {detailLoading ? <div className="item-db-state">Загрузка паспорта…</div> : null}
          {connector === 'passport' && !detailLoading ? <div className="passport-groups">{groups.map((group) => {
            const editing = editGroup === group.key;
            return <section className="passport-group" key={group.key}><header><strong>{group.label}</strong><div className="passport-group-actions">{editing ? <><button className="passport-icon-btn save" disabled={saving} onClick={() => void saveGroup(group)}>✓</button><button className="passport-icon-btn" disabled={saving} onClick={() => { setEditGroup(null); setDraft({}); }}>×</button></> : <button className="passport-icon-btn" disabled={archive} onClick={() => startEdit(group)} title="Редактировать">✎</button>}</div></header><div className="passport-fields">{group.fields.map(([key, label, type]) => <div className={`passport-field ${type === 'textarea' ? 'wide' : ''}`} key={key}><span>{label}</span>{editing ? (type === 'textarea' ? <textarea value={draft[key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} /> : <input type={type === 'number' ? 'number' : 'text'} value={draft[key] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />) : <strong title={displayValue(fieldValue(group.key, key))}>{displayValue(fieldValue(group.key, key))}</strong>}</div>)}</div></section>;
          })}</div> : null}

          {connector === 'prices' ? <section className="passport-group"><header><strong>История изменения цен</strong></header><div className="item-price-history">{priceHistory.length ? priceHistory.map((entry) => <div key={entry.id}><strong>{priceHistoryLabel(entry)}</strong><small>{entry.source_name}</small><time>{entry.observed_at ? new Date(entry.observed_at).toLocaleString() : '—'}</time></div>) : <div className="item-db-state">Истории пока нет</div>}</div></section> : null}
          {connector === 'evidence' ? <section className="passport-group"><header><strong>Источники / Evidence</strong></header><pre className="passport-lazy-json">{JSON.stringify(evidence, null, 2)}</pre></section> : null}
          {connector === 'metrics' ? <section className="passport-group"><header><strong>Метрики</strong></header><pre className="passport-lazy-json">{JSON.stringify(metrics, null, 2)}</pre></section> : null}
        </> : <div className="item-db-state">Выберите предмет</div>}
      </aside>
    </div>}
    {priceImportOpen ? <PriceImportDialog activeServerId={serverId} onClose={() => setPriceImportOpen(false)} onImported={refreshAfterPriceImport} /> : null}
  </section>;
}
