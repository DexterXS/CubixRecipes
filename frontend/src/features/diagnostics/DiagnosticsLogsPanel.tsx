import { DebugEventsList, type DebugEventCategory, type DebugEventItem, type DebugEventLevel } from './DebugEventsList';
import {DebugPreferenceControls} from '../settings/TechnicalPreferenceControls';

type DiagnosticsLogsPanelProps = {
  events: DebugEventItem[];
  categoryLabels: Record<DebugEventCategory, string>;
  levelLabels: Record<DebugEventLevel, string>;
  categoryFilters: Record<DebugEventCategory, boolean>;
  levelFilters: Record<DebugEventLevel, boolean>;
  debugActive: boolean;
  canManageSettings?:boolean;
  canUseDebug?:boolean;
  focusRevision?:number;
  onDebugEnabledChange?:(enabled:boolean)=>void;
  onCategoryFilterChange: (category: DebugEventCategory, enabled: boolean) => void;
  onLevelFilterChange: (level: DebugEventLevel, enabled: boolean) => void;
};

export function DiagnosticsLogsPanel({events,categoryLabels,levelLabels,categoryFilters,levelFilters,debugActive,canManageSettings=false,canUseDebug=true,focusRevision,onDebugEnabledChange,onCategoryFilterChange,onLevelFilterChange}: DiagnosticsLogsPanelProps) {
  return <div className="debug-section-grid">
    <DebugPreferenceControls enabled={debugActive} editable={canManageSettings} showToggle={canManageSettings}
      categoryLabels={categoryLabels} levelLabels={levelLabels} categories={categoryFilters} levels={levelFilters}
      onEnabledChange={onDebugEnabledChange} onCategoryChange={onCategoryFilterChange} onLevelChange={onLevelFilterChange} focusRevision={focusRevision}/>
    {canUseDebug&&<section className="settings-section">
      <div className="settings-section-title"><h3>Лента событий</h3><span>{debugActive?`Событий: ${events.length}`:'Debug выключен.'}</span></div>
      <DebugEventsList events={events} categoryLabels={categoryLabels} emptyMessage={debugActive?'Выполни действие в интерфейсе, чтобы оно появилось здесь.':'Включи отладку для сбора событий.'}/>
    </section>}
  </div>;
}
