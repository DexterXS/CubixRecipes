import type { WorkspaceTab } from '../../app/workspaceNavigation';
import type { DiagnosticsSectionId, TechnicalPanelSection } from '../diagnostics/TechnicalPanelShell';

export type NavTab={id:string;label:string;description?:string};
export type NavigationDestination={tab:WorkspaceTab;section?:DiagnosticsSectionId;view?:string;action?:'wipe'}|{settings:true;control?:string};
export type NavigationEntry={id:string;label:string;path:string;keywords:string;icon:string;destination:NavigationDestination};
export type NavigationLanguage='ru'|'en';
const GROUPS=[
  {id:'crafts',ru:'Создание',en:'Crafts',icon:'crafts',tabs:['editor','recipe','machines']},
  {id:'catalog',ru:'Справочники',en:'Reference',icon:'catalog',tabs:['itemdb','entities','bestiary','commands']},
  {id:'server',ru:'Сервер',en:'Server',icon:'server',tabs:['staff','nicks','auctions']},
  {id:'work',ru:'Рабочее',en:'Workspace',icon:'folder',tabs:['tasks','cloud']},
  {id:'system',ru:'Система',en:'System',icon:'technical',tabs:['technical']},
] as const;
export function groupNavigation<T extends NavTab>(tabs:T[],lang:NavigationLanguage='ru'){
 const used=new Set<string>();
 const result:Array<{id:string;label:string;icon:string;tabs:T[]}>=GROUPS.flatMap(g=>{
   const members=g.tabs.flatMap(id=>tabs.filter(t=>t.id===id));members.forEach(t=>used.add(t.id));
   return members.length?[{id:g.id,label:g[lang],icon:g.icon,tabs:members}]:[];
 });
 const rest=tabs.filter(t=>!used.has(t.id));if(rest.length)result.push({id:'other',label:lang==='ru'?'Другое':'Other',icon:'folder',tabs:rest});
 return result;
}
const tabMeta:Record<string,{icon:string;keys:string}>={
 editor:{icon:'crafts',keys:'крафт рецепт редактор верстак NEI предметы создать shaped shapeless hypercube гиперкуб кубикс крафт'},
 machines:{icon:'machines',keys:'механизм машина рецепт станок печь компрессор enderio thermal avaritia механизм конструктор вход выход энергия'},
 itemdb:{icon:'itemdb',keys:'предмет ресурс карточка база каталог свойства цена ранг стадия этап материал NBT meta id'},
 entities:{icon:'entities',keys:'сущности моб дракон монстр босс entity'},
 bestiary:{icon:'bestiary',keys:'книга бестиарий лут добыча статья спавн мир биом'},
 commands:{icon:'commands',keys:'команды инструкция справочник abp команда чат модерация'},
 staff:{icon:'staff',keys:'персонал сотрудник состав досье варн выговор устник лог повышение онлайн'},
 nicks:{icon:'nicks',keys:'ники никнейм игроки ник имя пользователи посещение вайп вход список txt выгрузить экспорт'},
 auctions:{icon:'auctions',keys:'аукцион лот продажа расписание план ставки'},
 recipe:{icon:'crafts',keys:'черновики предложения шаблоны заготовки модерация крафтов'},
 tasks:{icon:'tasks',keys:'задачи работа задания доска'},
 cloud:{icon:'folder',keys:'файлы облако скрипт zs загрузка скачивание zen script'},
 technical:{icon:'technical',keys:'техраздел инструменты админ администрирование настройки подключение'},
};
export function navIcon(tab:string){return tabMeta[tab]?.icon||'folder'}
const techMeta:Record<DiagnosticsSectionId,{icon:string;keys:string}>={
 access:{icon:'staff',keys:'доступ роль права разграничение пользователь звание учетная запись регистрация google почта whitelist'},
 nickSettings:{icon:'nicks',keys:'ник nicksync api апи источник токен статистика игроки подключение'},
 itemPrices:{icon:'prices',keys:'цены минимальная цена стоимость price импорт оценка'},
 mcp:{icon:'mcp',keys:'mcp ии ключ API подключение модель агент'},
 modIcons:{icon:'itemdb',keys:'каталог импорт обновление каталога иконки атласы itempanel id'},
 iconSettings:{icon:'image',keys:'иконки оформление профиль телефон компьютер размер анимация'},
 modReplacement:{icon:'machines',keys:'замена мода предметов массовая файлы mod replacement'},
 overview:{icon:'diagnostics',keys:'диагностика статус сервер здоровье backend состояние журнал лог отладка debug'},
};
type ViewSpec={section:DiagnosticsSectionId;view?:string;action?:'wipe';label:string;keys:string};
const subviews:ViewSpec[]=[
 {section:'access',view:'users',label:'Аккаунты и доступ',keys:'персонал пользователь ник регистрация подтверждение почта индивидуальные права сервер'},
 {section:'access',view:'roles',label:'Права ролей',keys:'матрица разрешения звание видимость вкладок доступ'},
 {section:'access',view:'whitelist',label:'Допуск на сайт',keys:'допуск список почта whitelist вайтлист google drive таблица состава белый список'},
 {section:'modIcons',view:'atlases',label:'Атласы',keys:'атласы иконки загрузить zip png текстуры'},
 {section:'modIcons',view:'aliases',label:'Регистр ID',keys:'название id регистр букв алиас ошибки предметов'},
 {section:'modIcons',view:'ore',label:'OreDict',keys:'ордикт словарь руд ore dictionary приоритет модов группы'},
 {section:'modIcons',action:'wipe',label:'Обновление вайпа',keys:'вайп импорт itempanel атласы загрузить обновить данные'},
 {section:'iconSettings',view:'controls',label:'Шестерёнки настройки иконок',keys:'иконка настройки шестеренка быстрый редактор включить показывать'},
 {section:'iconSettings',view:'desktop',label:'Иконки · ПК',keys:'профиль компьютер desktop оформление'},
 {section:'iconSettings',view:'mobile',label:'Иконки · телефон',keys:'профиль телефон мобильная mobile оформление'},
 {section:'overview',view:'status',label:'Состояние сайта',keys:'health статус диагностика отчет сервер'},
 {section:'overview',view:'logs',label:'Журнал событий',keys:'логи лог журнал ошибок debug отладка события'},
 {section:'overview',view:'debug',label:'Режим отладки',keys:'debug лог журнал диагностика категории уровни фильтры включить'},
 {section:'overview',view:'staff-integration',label:'Интеграции персонала',keys:'служебные инструменты персонал telegram телеграмм подключение миграция архив'},
 {section:'overview',view:'staff-source',label:'Прямое чтение таблицы',keys:'проверка google sheets состав синхронизация подключение персонал'},
 {section:'overview',view:'staff-migration',label:'Старые привязки Telegram',keys:'телеграмм бот миграция перенос пакеты подтверждение'},
 {section:'overview',view:'staff-archive',label:'Полный архив Telegram',keys:'телеграмм бот архив квитанция контрольная сумма перенос история'},
];
const settings=[
 {control:'ui-scale',label:'Масштаб интерфейса',keys:'размер элементов масштаб шрифт экран',admin:true},
 {control:'nei-page-size',label:'Иконок NEI на страницу',keys:'размер страницы количество предметов nei инвентарь',admin:true},
 {control:'shared-craft-draft-enabled',label:'Общий крафтовый стол',keys:'общий стол черновик между серверами',admin:true},
 {control:'icon-settings-enabled',label:'Шестерёнки настройки иконок',keys:'иконка настройки шестеренка',admin:true,technical:true},
 {control:'hotkey-debug-enabled',label:'Режим отладки',keys:'debug лог журнал диагностика',admin:true,technical:true},
 {control:'nei-favorite-hotkey',label:'Горячая клавиша избранного NEI',keys:'избранное кнопка сочетание hotkey закладки',admin:false},
 {control:'nei-hidden-patterns',label:'Скрытые предметы NEI',keys:'скрыть фильтр исключить blacklist шаблон предмет',admin:false},
];
export function buildNavigationSearch(tabs:NavTab[],sections:TechnicalPanelSection[],rights:{canOpenSettings:boolean;canManageSettings:boolean;canUseNeiFavorites:boolean;canUseDebug:boolean;isRoot?:boolean;integratedDrafts?:boolean;standaloneDrafts?:boolean},language:NavigationLanguage='ru'):NavigationEntry[]{
 const visible=new Set(tabs.map(t=>t.id));
 const entries=groupNavigation(tabs,language).flatMap(g=>g.tabs.map(t=>({id:'tab:'+t.id,label:t.label.replace(/^📖\s*/,''),
    path:g.label,keywords:(t.description||'')+' '+(tabMeta[t.id]?.keys||''),icon:navIcon(t.id),destination:{tab:t.id as WorkspaceTab}})));
 const result:NavigationEntry[]=[...entries];
 if((rights.integratedDrafts||rights.standaloneDrafts||visible.has('recipe'))&&(visible.has('editor')||visible.has('recipe')))result.push({id:'crafts:drafts',label:language==='ru'?'Черновики':'Drafts',path:language==='ru'?'Создание › Крафты':'Crafts › Recipes',keywords:'черновики шаблоны заготовки сохраненные рецепты drafts предложения альтернативы',icon:'drafts',destination:rights.integratedDrafts&&visible.has('editor')?{tab:'editor',view:'drafts'}:{tab:'recipe',view:'drafts'}});
 if(visible.has('technical')){
  for(const s of sections.filter(s=>s.visible)){
   result.push({id:'tech:'+s.id,label:s.label,path:'Техраздел',keywords:s.description+' '+techMeta[s.id].keys,icon:techMeta[s.id].icon,destination:{tab:'technical',section:s.id}});
   for(const v of subviews.filter(x=>x.section===s.id&&(x.view!=='logs'||rights.canUseDebug)&&(!['debug','controls'].includes(x.view||'')||rights.canManageSettings)&&(!x.view?.startsWith('staff-')||rights.isRoot===true))){
    result.push({id:'sub:'+s.id+':'+(v.view||v.action),label:v.label,path:'Техраздел › '+s.label,keywords:v.keys,icon:techMeta[s.id].icon,destination:{tab:'technical',section:s.id,view:v.view,action:v.action}});
   }
  }
 }
 if(rights.canOpenSettings){
  result.push({id:'settings',label:language==='ru'?'Настройки':'Settings',path:'Система',keywords:'настройки интерфейс приложение параметры settings',icon:'technical',destination:{settings:true}});
  for(const s of settings.filter(s=>(s.admin?rights.canManageSettings:rights.canUseNeiFavorites)&&(!s.technical||!visible.has('technical')))){
   result.push({id:'settings:'+s.control,label:s.label,path:'Настройки',keywords:s.keys,icon:'technical',destination:{settings:true,control:s.control}});
  }
 }
 return result;
}
const norm=(s:string)=>s.toLocaleLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function searchNavigation(entries:NavigationEntry[],query:string):NavigationEntry[]{
 const q=norm(query);if(!q)return [];
 const words=q.split(' ');
 return entries.map((entry,i)=>{
   const label=norm(entry.label),hay=norm(entry.label+' '+entry.path+' '+entry.keywords);
   if(!words.every(w=>hay.includes(w)))return {entry,score:-1,i};
   return {entry,i,score:(label===q?100:label.startsWith(q)?65:label.includes(q)?45:0)+words.reduce((a,w)=>a+(label.split(' ').some(x=>x.startsWith(w))?10:1),0)};
 }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score||a.i-b.i).map(x=>x.entry);
}
