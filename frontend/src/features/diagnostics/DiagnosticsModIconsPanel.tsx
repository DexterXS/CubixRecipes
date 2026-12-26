import { TechnicalSubnav } from './TechnicalSubnav';
import { useMemo, useState } from 'react';
import { Panel } from '../../components/Panel';
import { ItemSprite } from '../icons/ItemSprite';
import type { ModIconAdminStatus, ModIconAtlasManifest } from '../../types';
import { normalizeSpriteSourceRect, spriteStyle } from '../../services/atlas/spriteGeometry';
import { formatFileSize } from '../../utils/formatFileSize';
import { missingModIcons } from './modIconCoverage';
import './DiagnosticsModIconsPanel.css';

type DiagnosticsModIconsPanelProps = {
  status: ModIconAdminStatus | null;
  catalogEntries: readonly { key: string; meta: number; raw?: string }[];
  manifest: ModIconAtlasManifest | null;
  message: string;
  uploading: boolean;
  generating: boolean;
  archiveAction: string;
  normalizeImageUrl: (imageUrl: string) => string;
  onRefreshStatus: () => void;
  onDownloadArchive: (filename: string) => void;
  onCleanArchive: (filename: string) => void;
  onDeleteArchive: (filename: string) => void;
};

export function DiagnosticsModIconsPanel({
  status,
  catalogEntries,
  manifest,
  message,
  uploading,
  generating,
  archiveAction,
  normalizeImageUrl,
  onRefreshStatus,
  onDownloadArchive,
  onCleanArchive,
  onDeleteArchive
}: DiagnosticsModIconsPanelProps) {
  const activeManifest = status?.manifest ?? manifest;
  const [query, setQuery] = useState('');
  const [previewQuery,setPreviewQuery]=useState('');
  const [previewPage,setPreviewPage]=useState(0);
  const [active,setActive]=useState<'archives'|'missing'|'preview'>('archives');
  const coverage = useMemo(() => missingModIcons(catalogEntries, activeManifest, status), [catalogEntries, activeManifest, status]);
  const visibleMissing = coverage?.missing.filter(mod => mod.id.toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  const atlasEntries=useMemo(()=>activeManifest?[...Object.values(activeManifest.entries.x32),...Object.values(activeManifest.entries.x256)]:[],[activeManifest]);
  const filteredPreview=useMemo(()=>atlasEntries.filter(entry=>`${entry.modid} ${entry.key??''} ${entry.iconName??''}`.toLowerCase().includes(previewQuery.trim().toLowerCase())),[atlasEntries,previewQuery]);
  const pages=Math.max(1,Math.ceil(filteredPreview.length/120));
  const page=Math.min(previewPage,pages-1);
  const visiblePreview=filteredPreview.slice(page*120,(page+1)*120);

  return (
    <div className="workspace-layout workspace-layout-admin">
      <TechnicalSubnav label="Разделы атласов" items={[{id:"archives",label:"Архивы"},{id:"missing",label:"Отсутствуют"},{id:"preview",label:"Превью"}]} active={active} onSelect={setActive}/>
      <div className="workspace-column workspace-left" data-tech-active={active!=="preview"}>
        <div className="workspace-panel-shell panel-admin-mod-icons" data-tech-active={active==="archives"}>
          <Panel title="Архивы иконок" subtitle="ZIP архивы формата modid_x32.zip или modid_x256.zip с PNG внутри">
            <div className="file-actions">
              <button type="button" disabled={uploading || generating || Boolean(archiveAction)} onClick={onRefreshStatus}>Обновить статус</button>
              <span className="inline-hint">Загрузка ZIP и генерация атласов: «Обновление вайпа».</span>
            </div>
            {message ? <div className="inline-status inline-status-default">{message}</div> : null}
            <div className="admin-file-list">
              {(status?.archives ?? []).map((archive) => (
                <div key={archive.name} className="admin-file-row">
                  <div>
                    <strong>{archive.name}</strong>
                    <span>{formatFileSize(archive.size)}</span>
                  </div>
                  <div className="admin-file-actions">
                    <span>{archive.modifiedAt ? new Date(archive.modifiedAt).toLocaleString() : '-'}</span>
                    <div className="inline-actions">
                      <button type="button" className="ghost-button" onClick={() => onDownloadArchive(archive.name)}>Скачать</button>
                      <button type="button" className="secondary-button" disabled={Boolean(archiveAction)} onClick={() => onCleanArchive(archive.name)}>
                        {archiveAction === `clean:${archive.name}` ? 'Очистка...' : 'Очистить лишнее'}
                      </button>
                      <button type="button" className="ghost-button danger-lite-button" disabled={Boolean(archiveAction)} onClick={() => onDeleteArchive(archive.name)}>
                        {archiveAction === `delete:${archive.name}` ? 'Удаление...' : 'Удалить'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {status && !status.archives.length ? <div className="inline-hint inline-hint-warning">Архивы ещё не загружены.</div> : null}
            </div>
          </Panel>
        </div>
        <div className="workspace-panel-shell panel-admin-mod-icons-missing" data-tech-active={active==="missing"}>
          <Panel title="🧩 Отсутствующие моды" subtitle="Моды из каталога, которых нет в ZIP-атласах; резервные иконки могут существовать">
            {coverage ? <>
              <div className="kv-grid mod-icon-coverage-summary">
                <div><span>В каталоге</span><strong>{coverage.totalMods}</strong></div>
                <div><span>Есть в атласах</span><strong>{coverage.coveredMods}</strong></div>
                <div><span>Отсутствуют</span><strong>{coverage.missing.length}</strong></div>
              </div>
              {coverage.missing.length ? <>
                <input type="search" aria-label="Поиск отсутствующего мода" placeholder="Поиск по ID мода" value={query} onChange={event=>setQuery(event.target.value)} />
                <div className="missing-atlas-mod-list" aria-label="Отсутствующие моды в ZIP-атласах">
                  {visibleMissing.map(mod=><div className="missing-atlas-mod-row" key={mod.id}>
                    <div><strong>{mod.id}</strong>{mod.archivePresent&&<small>ZIP загружен, иконок в атласе пока нет</small>}</div>
                    <span>{mod.variants} вар.</span>
                  </div>)}
                  {!visibleMissing.length&&<p className="inline-hint">Нет совпадений.</p>}
                </div>
              </> : <div className="inline-hint">Все моды каталога представлены в атласах.</div>}
              <p className="inline-hint">Подсчёт по ID мода; варианты с разным NBT не дублируются. Наличие мода не гарантирует наличие всех его иконок.</p>
            </> : <div className="inline-hint">Список появится после загрузки каталога и статуса атласов.</div>}
          </Panel>
        </div>
      </div>
      <div className="workspace-column workspace-right" data-tech-active={active==="preview"}>
        <div className="workspace-panel-shell panel-admin-mod-atlases">
          <Panel title="Атласы" subtitle="4096x4096 максимум, дополнительные страницы создаются автоматически">
            <div className="kv-grid">
              <div><span>Модов</span><strong>{activeManifest?.totalMods ?? 0}</strong></div>
              <div><span>Иконок</span><strong>{activeManifest?.totalIcons ?? atlasEntries.length}</strong></div>
              <div><span>Атласов</span><strong>{activeManifest?.atlases.length ?? 0}</strong></div>
              <div><span>Fallback</span><strong>itempanel atlas</strong></div>
            </div>
            {activeManifest?.rejected.length ? (
              <div className="inline-status inline-status-warning">Отклонено иконок: {activeManifest.rejected.length}</div>
            ) : null}
            <input type="search" aria-label="Поиск иконок атласа" placeholder="Мод или название иконки" value={previewQuery} onChange={e=>{setPreviewQuery(e.target.value);setPreviewPage(0);}}/>
            <div className="file-actions">
              <button type="button" disabled={page===0} onClick={()=>setPreviewPage(Math.max(0,page-1))}>‹</button>
              <span>{filteredPreview.length? page*120+1:0}–{Math.min((page+1)*120,filteredPreview.length)} из {filteredPreview.length}</span>
              <button type="button" disabled={page>=pages-1} onClick={()=>setPreviewPage(page+1)}>›</button>
            </div>
            <div className="mod-icon-preview-grid">
              {visiblePreview.map((entry) => {
                const atlas = activeManifest?.atlases.find((item) => item.file === entry.atlasFile);
                const imageUrl = normalizeImageUrl(entry.image_url);
                const rect = normalizeSpriteSourceRect({
                  x: entry.x,
                  y: entry.y,
                  w: entry.w,
                  h: entry.h,
                  columns: atlas?.columns,
                  rows: atlas?.rows,
                  tileSize: atlas?.tileSize ?? entry.size,
                  atlasWidth: atlas?.atlasWidth,
                  atlasHeight: atlas?.atlasHeight,
                  coordinateSpace: atlas?.coordinateSpace === 'cell' || entry.coordinateSpace === 'cell' ? 'cell' : 'pixel',
                  spacing: atlas?.spacing,
                  padding: atlas?.padding,
                  imageUrl
                });
                const style = (rect ? spriteStyle(rect, 40) : undefined) ?? {
                  display: 'block',
                  width: '40px',
                  height: '40px',
                  backgroundImage: `url(${imageUrl})`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: 'contain'
                };
                return (
                  <span
                    key={`${entry.size}-${entry.key ?? entry.modid}-${entry.x}-${entry.y}`}
                    className="mod-icon-preview"
                    title={`${entry.modid}: ${entry.iconName ?? entry.modid} x${entry.size}`}
                    aria-label={`mod-icon-${entry.key ?? entry.modid}-x${entry.size}`}
                  >
                    <ItemSprite atlasStyle={style} atlasClassName="mod-icon-preview-sprite" alt="" />
                  </span>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
