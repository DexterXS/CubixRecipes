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

test('technical preference search relocates debug/gear for permitted users and falls back without technical tab',()=>{
 const s=[...sections,{id:'iconSettings' as const,label:'Иконки',description:'Профили',visible:true}];
 const index=buildNavigationSearch(tabs,s,access);
 expect(searchNavigation(index,'режим отладки')[0].destination).toMatchObject({tab:'technical',section:'overview',view:'debug'});
 expect(searchNavigation(index,'шестерёнки настройки иконок')[0].destination).toMatchObject({tab:'technical',section:'iconSettings',view:'controls'});
 expect(index.some(e=>e.id==='settings:hotkey-debug-enabled')).toBe(false);
 const fallback=buildNavigationSearch(tabs.filter(t=>t.id!=='technical'),s,access);
 expect(searchNavigation(fallback,'режим отладки')[0].destination).toEqual({settings:true,control:'hotkey-debug-enabled'});
 const restricted=buildNavigationSearch(tabs,s.map(x=>({...x,visible:x.id==='overview'})),{...access,canManageSettings:false,canUseDebug:false});
 expect(restricted.some(e=>e.id==='sub:overview:debug'||e.id==='sub:iconSettings:controls')).toBe(false);
});

test('staff maintenance appears only for root and only within authorized technical search',()=>{
 const root=buildNavigationSearch(tabs,sections,{...access,isRoot:true});
 expect(searchNavigation(root,'прямое чтение таблицы')[0].destination).toMatchObject({tab:'technical',section:'overview',view:'staff-source'});
 expect(searchNavigation(root,'полный архив telegram')[0].destination).toMatchObject({tab:'technical',section:'overview',view:'staff-archive'});
 expect(searchNavigation(root,'старые привязки telegram')[0].destination).toMatchObject({tab:'technical',section:'overview',view:'staff-migration'});
 const other=buildNavigationSearch(tabs,sections,{...access,isRoot:false});expect(other.some(e=>e.id.startsWith('sub:overview:staff-'))).toBe(false);
 const revoked=buildNavigationSearch(tabs.filter(t=>t.id!=='technical'),sections,{...access,isRoot:true});expect(revoked.some(e=>e.id.startsWith('sub:overview:staff-'))).toBe(false);
});

test('embedded draft search uses authorized editor and never exposes a denied route',()=>{
 const display=tabs.filter(t=>t.id!=='recipe');const index=buildNavigationSearch(display,sections,{...access,integratedDrafts:true});
 expect(searchNavigation(index,'черновики')[0].destination).toEqual({tab:'editor',view:'drafts'});
 expect(index.some(e=>e.id==='tab:recipe')).toBe(false);
 const denied=buildNavigationSearch(display.filter(t=>t.id!=='editor'),sections,{...access,integratedDrafts:true});expect(denied.some(e=>e.id==='crafts:drafts')).toBe(false);
 const fallback=buildNavigationSearch(tabs,sections,access);expect(searchNavigation(fallback,'черновики')[0].destination).toMatchObject({tab:'recipe'});const standalone=buildNavigationSearch(display,sections,{...access,standaloneDrafts:true});expect(searchNavigation(standalone,'черновики')[0].destination).toEqual({tab:'recipe',view:'drafts'});
});
