import type { WorkspaceNavigationItem, WorkspaceTab } from './workspaceNavigation';
import { setSpecialWorkspace, useSpecialWorkspace } from './specialWorkspace';

type AppWorkspaceNavProps = {
  tabs: WorkspaceNavigationItem[];
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
};

export function AppWorkspaceNav({ tabs, activeTab, onSelectTab }: AppWorkspaceNavProps) {
  const specialWorkspace = useSpecialWorkspace();

  const handleSelect = (tab: WorkspaceTab) => {
    if (tab === 'cubixcraft' || tab === 'itemdb') {
      setSpecialWorkspace(tab);
      return;
    }
    if (specialWorkspace) setSpecialWorkspace(null);
    onSelectTab(tab);
  };

  return (
    <nav className="main-tabs app-workspace-nav" aria-label="workspace-tabs">
      {tabs.map((tab) => {
        const active = tab.id === 'cubixcraft' || tab.id === 'itemdb'
          ? specialWorkspace === tab.id
          : (!specialWorkspace && activeTab === tab.id);
        return (
          <button
            key={tab.id}
            type="button"
            data-testid={`workspace-tab-${tab.id}`}
            aria-label={tab.label}
            className={`main-tab-button app-workspace-nav-button area-${tab.area} ${active ? 'active' : ''}`.trim()}
            onClick={() => handleSelect(tab.id)}
          >
            <span className="app-workspace-nav-label">{tab.label}</span>
            <span className="app-workspace-nav-description">{tab.description}</span>
          </button>
        );
      })}
    </nav>
  );
}
