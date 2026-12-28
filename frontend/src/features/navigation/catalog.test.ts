import {expect,test} from 'vitest';
import {groupNavigation,buildNavigationSearch,searchNavigation} from './catalog';
import {buildWorkspaceNavigation} from '../../app/workspaceNavigation';
const rights={canCreateTemplates:true,canEditRecipes:true,canManageCloudFiles:true,canManageTasks:true,canUseTechnicalPanel:true,canUseStaff:true,canUseMachines:true,canUseNicks:true};
const tabs=buildWorkspaceNavigation('ru',rights);
const sections=[{id:'modIcons' as const,label:'Каталог',description:'Импорт',visible:true},{id:'access' as const,label:'Доступ',description:'Права',visible:false},{id:'nickSettings' as const,label:'Ники · подключение',description:'Источник',visible:false},{id:'overview' as const,label:'Диагностика',description:'Журнал',visible:true}];
const access={canOpenSettings:true,canManageSettings:true,canUseNeiFavorites:false,canUseDebug:false};
test('all 13 existing tabs belong to exactly one of five coherent groups',()=>{
 const groups=groupNavigation(tabs,'ru');expect(groups).toHaveLength(5);expect(tabs).toHaveLength(13);
 expect(groups.flatMap(g=>g.tabs.map(t=>t.id)).sort()).toEqual(tabs.map(t=>t.id).sort());
});
test('search resolves deep destinations and synonyms, without exposing restricted subsections',()=>{
 const index=buildNavigationSearch(tabs,sections,access);
 expect(searchNavigation(index,'ордИКТ')[0]?.destination).toEqual({tab:'technical',section:'modIcons',view:'ore',action:undefined});
 expect(searchNavigation(index,'атласы')[0]?.destination).toMatchObject({tab:'technical',section:'modIcons',view:'atlases'});
 expect(searchNavigation(index,'права ролей')).toHaveLength(0);
 expect(searchNavigation(index,'токен nicksync')).toHaveLength(0);
 expect(searchNavigation(index,'журнал событий')).toHaveLength(0);
 expect(searchNavigation(index,'масштаб')[0]?.destination).toEqual({settings:true,control:'ui-scale'});
 expect(searchNavigation(index,'скрытые предметы NEI')).toHaveLength(0);
});
test('server role-specific tab revocation also removes all corresponding search results and empty groups',()=>{
 const roles=['default','helper','junior_moderator','moderator','senior_moderator','junior_admin','admin','senior_admin','deputy_manager','manager'];
 for(const [i,role] of roles.entries()){
  const allowedTabs=i===0?['editor','itemdb','entities']:i===1?['editor','staff']:i>=6?tabs.map(t=>t.id).filter(k=>k!=='nicks'):['editor','commands','technical','recipe'];
  const visible=buildWorkspaceNavigation('ru',{...rights,allowedTabs});
  const index=buildNavigationSearch(visible,sections,{...access,canOpenSettings:i>=6,canManageSettings:i>=6});
  expect(index.filter(e=>e.id.startsWith('tab:')).map(e=>e.id.slice(4)).sort(),role).toEqual(allowedTabs.sort());
  for(const entry of index){if('tab'in entry.destination)expect(allowedTabs).toContain(entry.destination.tab);}
  expect(index.some(e=>e.id==='tab:nicks')).toBe(false);
  if(!allowedTabs.includes('technical'))expect(index.some(e=>e.id.startsWith('tech:')||e.id.startsWith('sub:'))).toBe(false);
 }
});
