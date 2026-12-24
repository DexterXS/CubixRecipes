import { MobileHintButton } from './MobileHintButton';

export type MobileCraftsTab = 'craft' | 'nei' | 'favorites' | 'drafts' | 'more';

interface MobileCraftsNavigationProps {
  activeTab: MobileCraftsTab;
  onSelect: (tab: MobileCraftsTab) => void;
  showFavorites: boolean;
  showDrafts: boolean;
  english?: boolean;
}

const NAVIGATION_SYMBOLS: Record<MobileCraftsTab, string> = {
  craft: '🛠️',
  nei: '📦',
  favorites: '⭐',
  drafts: '📁',
  more: '⋯'
};

export function MobileCraftsNavigation({ activeTab, onSelect, showFavorites, showDrafts, english = false }: MobileCraftsNavigationProps) {
  const labels: Record<MobileCraftsTab, string> = english
    ? { craft: 'Craft', nei: 'NEI', favorites: 'Favorites', drafts: 'Drafts', more: 'More' }
    : { craft: 'Крафт', nei: 'NEI', favorites: 'Избранное', drafts: 'Черновики', more: 'Ещё' };
  const hints: Record<MobileCraftsTab, string> = english
    ? {
      craft: 'Open the recipe crafting grid',
      nei: 'Open the item catalog to add an ingredient to the recipe',
      favorites: 'Open saved items and categories',
      drafts: 'Open saved recipe templates',
      more: 'Open additional editor actions'
    }
    : {
      craft: 'Открыть сетку крафта рецепта',
      nei: 'Открыть каталог предметов для добавления в рецепт',
      favorites: 'Открыть сохранённые предметы и категории',
      drafts: 'Открыть сохранённые шаблоны рецептов',
      more: 'Открыть дополнительные действия редактора'
    };
  const items: Array<{ id: MobileCraftsTab; label: string; visible: boolean }> = [
    { id: 'craft', label: labels.craft, visible: true },
    { id: 'nei', label: labels.nei, visible: true },
    { id: 'favorites', label: labels.favorites, visible: showFavorites },
    { id: 'drafts', label: labels.drafts, visible: showDrafts },
    { id: 'more', label: labels.more, visible: true }
  ];

  return (
    <nav className="mobile-crafts-navigation" aria-label={english ? 'Editor tools' : 'Инструменты редактора'}>
      {items.filter((item) => item.visible).map((item) => (
        <MobileHintButton
          key={item.id}
          type="button"
          className={`mobile-crafts-navigation-item ${activeTab === item.id ? 'is-active' : ''}`.trim()}
          data-mobile-crafts-tab={item.id}
          aria-controls={`mobile-crafts-page-${item.id}`}
          aria-current={activeTab === item.id ? 'page' : undefined}
          aria-label={item.label}
          hint={hints[item.id]}
          hintPlacement="above"
          onClick={() => onSelect(item.id)}
        >
          <span className="mobile-crafts-navigation-symbol" aria-hidden="true">{NAVIGATION_SYMBOLS[item.id]}</span>
          <span>{item.label}</span>
        </MobileHintButton>
      ))}
    </nav>
  );
}
