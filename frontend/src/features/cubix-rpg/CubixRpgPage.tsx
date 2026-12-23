import { useState } from 'react';
import type { UiLanguage } from '../../types';
import { bossTiers, CUBIX_RPG_SNAPSHOT_DATE, filterCubixBosses, type BossTier, type CubixBoss, type RitualMaterial } from './bossCatalog';
import { entityCategoryCount, filterEntityReferences } from '../entity-catalog/entityCatalog';
import { EntityReferenceCard } from '../entity-catalog/EntityReferenceCard';
import { entityLabels } from '../entity-catalog/entityLabels';
import './CubixRpgPage.css';

const translations = {
  ru: {
    subtitle: 'CubixRPG · от слабых к сильным',
    info: 'Снимок игрового справочника от 23.12.2026. CubixRPG установлен на HiTech и HiTech Mobile; характеристики и доступность отдельных боссов на каждом сервере не проверены в реальном времени.',
    source: 'Источники: игровой справочник (скриншоты), ID из cae_spawners_gameplay.cfg. Неизвестные данные отмечены «—».',
    search: 'Поиск по названию или Entity ID', all: 'Все', shown: 'Показано', empty: 'Боссы не найдены.',
    health: 'Здоровье', physical: 'Физическая', projectile: 'Снаряды', magic: 'Магическая', protection: 'Защита',
    melee: 'Ближний урон', ranged: 'Дальний урон', radius: 'Радиус', gameXp: 'Игровой опыт', unknown: 'Не видно на снимке',
    ritual: 'Ритуал призыва', visible: 'Материалы, видимые в справочнике. Точная схема не восстановлена.',
    partial: 'Часть списка обрезана на снимке. Полный состав неизвестен.', overWater: 'Ритуал необходимо построить над водой.',
    loot: 'Лут', lootInfo: 'Точные ID предметов и полная таблица выпадения пока не получены. Игровой опыт не является XP боевого пропуска.',
    tiers: { ordinary: 'Обычный', epic: 'Эпический', highest: 'Высший' },
    materials: { chiseledBricks: 'Резные каменные кирпичи', redstone: 'Красная пыль', enchantingTable: 'Стол зачарований', stoneWall: 'Каменная оградка', witherSkull: 'Череп скелета-иссушителя' }
  },
  en: {
    subtitle: 'CubixRPG · weakest to strongest',
    info: 'In-game compendium snapshot, 23 Dec 2026. CubixRPG is installed on HiTech and HiTech Mobile; individual boss stats and availability have not been verified live on each server.',
    source: 'Sources: in-game compendium (screenshots), entity IDs from cae_spawners_gameplay.cfg. Unknown values are marked “—”.',
    search: 'Search name or Entity ID', all: 'All', shown: 'Showing', empty: 'No matching bosses.',
    health: 'Health', physical: 'Physical', projectile: 'Projectiles', magic: 'Magic', protection: 'Defense',
    melee: 'Melee damage', ranged: 'Ranged damage', radius: 'Detection radius', gameXp: 'Game XP', unknown: 'Not visible in screenshot',
    ritual: 'Summoning ritual', visible: 'Materials visible in the compendium. The exact layout has not been reconstructed.',
    partial: 'The list is cropped in the screenshot. The full recipe is unknown.', overWater: 'Build the ritual over water.',
    loot: 'Loot', lootInfo: 'Exact item IDs and the complete loot table have not been obtained. Game XP is not Battle Pass XP.',
    tiers: { ordinary: 'Ordinary', epic: 'Epic', highest: 'Highest' },
    materials: { chiseledBricks: 'Chiseled stone bricks', redstone: 'Redstone dust', enchantingTable: 'Enchanting table', stoneWall: 'Stone wall', witherSkull: 'Wither skeleton skull' }
  }
} as const;

type Labels = typeof translations[UiLanguage];
const tierIcons: Record<BossTier, string> = { ordinary: '⚔️', epic: '🛡️', highest: '👑' };
const materialIcons: Record<RitualMaterial, string> = { chiseledBricks: '🧱', redstone: '🔴', enchantingTable: '📖', stoneWall: '🪨', witherSkull: '💀' };

function BossCard({ boss, labels, format }: { boss: CubixBoss; labels: Labels; format: (value: number) => string }) {
  const defenses = [
    [labels.physical, boss.defense.physical], [labels.projectile, boss.defense.projectile], [labels.magic, boss.defense.magic]
  ] as const;
  return (
    <article className={`rpg-boss-card rpg-tier-${boss.tier}`} aria-labelledby={`rpg-boss-${boss.rank}`}>
      <header className="rpg-boss-header">
        <span className="rpg-rank" aria-hidden="true">{String(boss.rank).padStart(2, '0')}</span>
        <div className="rpg-boss-heading">
          <span className="rpg-tier-badge">{tierIcons[boss.tier]} {labels.tiers[boss.tier]}</span>
          <h2 id={`rpg-boss-${boss.rank}`}>{boss.name}</h2>
        </div>
      </header>
      <dl className="rpg-health">
        <dt>{labels.health}</dt><dd>{format(boss.health)} <small>HP</small></dd>
      </dl>
      <section className="rpg-defenses" aria-label={labels.protection}>
        {defenses.map(([name, value]) => (
          <div className="rpg-defense" key={name}>
            <div><span>{name}</span><strong>{value}%</strong></div>
            <div className="rpg-defense-track" aria-hidden="true"><span style={{ width: `${value}%` }} /></div>
          </div>
        ))}
      </section>
      <dl className="rpg-stats">
        <div><dt>{labels.melee}</dt><dd>{format(boss.damage.melee)}</dd></div>
        <div><dt>{labels.ranged}</dt><dd>{format(boss.damage.ranged)}</dd></div>
        <div><dt>{labels.radius}</dt><dd>{format(boss.detectionRadius)}</dd></div>
        <div><dt>{labels.gameXp}</dt><dd title={boss.gameExperience === null ? labels.unknown : undefined}>{boss.gameExperience === null ? '—' : `${format(boss.gameExperience)} XP`}</dd></div>
      </dl>
      <div className="rpg-entity"><span>Entity ID</span><code>{boss.entityId}</code></div>
      <details className="rpg-ritual">
        <summary>{labels.ritual}</summary>
        <p>{boss.ritual.coverage === 'partial' ? labels.partial : labels.visible}</p>
        {boss.ritual.overWater && <p className="rpg-water">💧 {labels.overWater}</p>}
        <ul>{boss.ritual.materials.map(({ material, amount }) => (
          <li key={material}><span>{materialIcons[material]} {labels.materials[material]}</span><strong>×{amount}</strong></li>
        ))}</ul>
      </details>
    </article>
  );
}

export function CubixRpgPage({ language = 'ru' }: { language?: UiLanguage }) {
  const labels = translations[language];
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<BossTier | 'all' | 'unknown'>('all');
  const entries = tier === 'unknown' ? [] : filterCubixBosses(query, tier);
  const additional = tier === 'all' || tier === 'unknown' ? filterEntityReferences('bosses', query) : [];
  const allCount = entityCategoryCount('bosses');
  const shown = entries.length + additional.length;
  const format = (value: number) => new Intl.NumberFormat(language === 'ru' ? 'ru-RU' : 'en-US').format(value);
  return (
    <section className="rpg-page" aria-label={labels.subtitle} data-snapshot-date={CUBIX_RPG_SNAPSHOT_DATE}>
      <p className="rpg-source-note">ℹ️ {labels.info}</p>
      <div className="rpg-controls">
        <label className="rpg-search"><span>{labels.search}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="EntityLordOfScourge…" /></label>
        <div className="rpg-filters" aria-label={language === 'ru' ? 'Редкость' : 'Tier'}>
          {(['all', ...bossTiers, 'unknown'] as const).map(value => (
            <button type="button" className={`rpg-filter ${tier === value ? 'active' : ''}`} aria-pressed={tier === value} onClick={() => setTier(value)} key={value}>
              {value === 'all' ? labels.all : value === 'unknown' ? entityLabels[language].tierUnknown : labels.tiers[value]} <span>{value === 'all' ? allCount : value === 'unknown' ? filterEntityReferences('bosses').length : filterCubixBosses('', value).length}</span>
            </button>
          ))}
        </div>
        <span className="rpg-result-count" role="status">{labels.shown}: {shown} / {allCount}</span>
      </div>
      {shown ? <div className="rpg-boss-grid">{entries.map(boss => <BossCard key={boss.entityId} boss={boss} labels={labels} format={format} />)}{additional.map(entity => <EntityReferenceCard key={entity.entityId} entity={entity} language={language} />)}</div>
        : <p className="rpg-empty">{labels.empty}</p>}
      <div className="rpg-source-note"><strong>{labels.loot}</strong><p>{labels.lootInfo}</p><p>{labels.source}</p></div>
    </section>
  );
}
