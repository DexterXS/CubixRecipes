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
          aria-current={activeTab === item.id ? 'page' : undefined}
          aria-label={item.label}
          title={item.label}
          hint={item.label}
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
