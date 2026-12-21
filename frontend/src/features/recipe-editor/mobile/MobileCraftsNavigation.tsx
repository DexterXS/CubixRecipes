import type { SVGProps } from 'react';

export type MobileCraftsTab = 'craft' | 'nei' | 'favorites' | 'drafts' | 'more';

interface MobileCraftsNavigationProps {
  activeTab: MobileCraftsTab;
  onSelect: (tab: MobileCraftsTab) => void;
  showFavorites: boolean;
  showDrafts: boolean;
}

type IconName = MobileCraftsTab;

function NavigationIcon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  const paths: Record<IconName, JSX.Element> = {
    craft: <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>,
    nei: <><path d="m4 5 4-2 8 4-4 2-8-4Z" /><path d="m4 5v8l4 4 8-4V7" /><path d="M8 9v8" /></>,
    favorites: <path d="m10 16.7-1.1-1C5 12.2 2.5 9.9 2.5 7.1A4.1 4.1 0 0 1 6.7 3c1.4 0 2.7.7 3.3 1.8A3.8 3.8 0 0 1 13.3 3a4.2 4.2 0 0 1 4.2 4.1c0 2.8-2.5 5.1-6.4 8.6l-1.1 1Z" />,
    drafts: <><rect x="4" y="3" width="12" height="14" rx="1.5" /><path d="M7 7h6M7 10h6M7 13h4" /></>,
    more: <><circle cx="4" cy="10" r="1.3" fill="currentColor" stroke="none" /><circle cx="10" cy="10" r="1.3" fill="currentColor" stroke="none" /><circle cx="16" cy="10" r="1.3" fill="currentColor" stroke="none" /></>
  };

  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false" {...props}>
      {paths[name]}
    </svg>
  );
}

export function MobileCraftsNavigation({ activeTab, onSelect, showFavorites, showDrafts }: MobileCraftsNavigationProps) {
  const items: Array<{ id: MobileCraftsTab; label: string; visible: boolean }> = [
    { id: 'craft', label: 'Крафт', visible: true },
    { id: 'nei', label: 'NEI', visible: true },
    { id: 'favorites', label: 'Избранное', visible: showFavorites },
    { id: 'drafts', label: 'Черновики', visible: showDrafts },
    { id: 'more', label: 'Ещё', visible: true }
  ];

  return (
    <nav className="mobile-crafts-navigation" aria-label="Инструменты редактора">
      {items.filter((item) => item.visible).map((item) => (
        <button
          key={item.id}
          type="button"
          className={`mobile-crafts-navigation-item ${activeTab === item.id ? 'is-active' : ''}`.trim()}
          data-mobile-crafts-tab={item.id}
          aria-current={activeTab === item.id ? 'page' : undefined}
          aria-label={item.label}
          onClick={() => onSelect(item.id)}
        >
          <NavigationIcon name={item.id} />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
