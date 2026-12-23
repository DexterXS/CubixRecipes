import { useState } from 'react';
import type { UiLanguage } from '../../types';
import { CubixRpgPage } from '../cubix-rpg/CubixRpgPage';
import { entityCategories, entityCategoryCount, filterEntityReferences, type EntityCategory } from './entityCatalog';
import { EntityReferenceCard, categoryIcons } from './EntityReferenceCard';
import { entityLabels } from './entityLabels';
import '../cubix-rpg/CubixRpgPage.css';
import './EntitiesPage.css';

function ReferenceCategory({ category, language }: { category: EntityCategory; language: UiLanguage }) {
  const labels = entityLabels[language];
  const [query, setQuery] = useState('');
  const entries = filterEntityReferences(category, query);
  return <section className="rpg-page" aria-label={labels.categories[category]}>
    <div className="rpg-controls">
      <label className="rpg-search"><span>{labels.search}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Entity ID…" /></label>
      <span className="rpg-result-count" role="status">{labels.shown}: {entries.length} / {entityCategoryCount(category)}</span>
    </div>
    {entries.length ? <div className="rpg-boss-grid">{entries.map(entity => <EntityReferenceCard key={entity.entityId} entity={entity} language={language} />)}</div> : <p className="rpg-empty">{labels.empty}</p>}
    <p className="rpg-source-note">{labels.refInfo}</p>
  </section>;
}

export function EntitiesPage({ language = 'ru' }: { language?: UiLanguage }) {
  const labels = entityLabels[language];
  const [category, setCategory] = useState<EntityCategory>('bosses');
  return <section className="rpg-page entities-page" aria-labelledby="entities-title">
    <div className="rpg-page-header">
      <div><h1 id="entities-title">{labels.title}</h1><p>{labels.subtitle}</p></div>
      <span className="rpg-read-only">🔒 {labels.readOnly}</span>
    </div>
    <p className="rpg-source-note">ℹ️ {labels.info}</p>
    <nav className="entity-categories" aria-label={language === 'ru' ? 'Категории сущностей' : 'Entity categories'}>
      {entityCategories.map(value => <button key={value} type="button" className={`rpg-filter ${category === value ? 'active' : ''}`} aria-pressed={category === value} onClick={() => setCategory(value)}><span aria-hidden="true" className="entity-category-icon">{categoryIcons[value]}</span>{labels.categories[value]} <span>{entityCategoryCount(value)}</span></button>)}
    </nav>
    {category === 'bosses' ? <CubixRpgPage language={language} /> : <ReferenceCategory key={category} category={category} language={language} />}
  </section>;
}
