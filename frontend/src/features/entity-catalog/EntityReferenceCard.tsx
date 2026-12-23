import type { UiLanguage } from '../../types';
import type { EntityReference } from './entityCatalog';
import { entityLabels } from './entityLabels';

export const categoryIcons = { dragons: '🐉', bosses: '⚔️', mobs: '🐾', other: '◇' } as const;

export function EntityReferenceCard({ entity, language }: { entity: EntityReference; language: UiLanguage }) {
  const labels = entityLabels[language];
  const titleId = `entity-${entity.entityId}`;
  return (
    <article className="rpg-boss-card entity-reference-card" aria-labelledby={titleId}>
      <header className="rpg-boss-header">
        <span className="rpg-rank" aria-hidden="true">{categoryIcons[entity.category]}</span>
        <div className="rpg-boss-heading"><span className="rpg-tier-badge">{labels.categories[entity.category]}{entity.category === 'bosses' ? ` · ${labels.rankUnknown}` : ''}</span><h2 id={titleId}>{entity.name[language]}</h2></div>
      </header>
      <div className="rpg-entity"><span>Entity ID</span><code>{entity.entityId}</code></div>
      <dl className="entity-reference-facts">
        <div><dt>{labels.mod}</dt><dd>{entity.mod ?? labels.unknown}</dd></div>
        <div><dt>{labels.source}</dt><dd>{labels.sources[entity.source]}</dd></div>
      </dl>
      <p className="entity-unknown">{labels.noStats}</p>
    </article>
  );
}
