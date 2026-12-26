import { useEffect, useMemo, useState } from 'react';
import { categories, commandByName, type Category, type Lang } from './catalog';
import { scanBestiary, type BestiaryCall } from './script';
import { entityReferences } from '../entity-catalog/entityCatalog';
import { literalDimensionId, resourceArticleId, trustedSourceLink } from './worldGuideIdentity';
import './bookPreview.css';

type IconRenderer = (raw: string) => React.ReactNode;
type NameResolver = (raw: string) => string | null;
type Props = { source: string; filename: string; lang: Lang; onEdit?: () => void; renderIcon?: IconRenderer; resolveItemName?: NameResolver };
type Page = {
  key: string;
  id: string;
  category: Category;
  name: string;
  description: string;
  records: BestiaryCall[];
  references?: BestiaryCall[];
  authoredName?: boolean;
  spawnRegistry?: boolean;
  location?: { world: string; biome?: string };
};
type Book = {
  pages: Map<Category, Page[]>;
  known: number;
  unknown: number;
  opaque: number;
};

function argument(call: BestiaryCall, index: number) {
  const arg = call.args[index];
  return arg?.kind === 'null' ? '' : arg?.text ?? arg?.raw ?? '';
}

function identity(call: BestiaryCall, category: Category): { key: string; id: string } {
  const args = call.args;
  const a = argument(call, 0), b = argument(call, 1);
  // Dynamic identities are deliberately left as distinct authored records.
  if (!call.editable || (['addDimension','addBiome','addMob'].includes(call.name) && !literalLocation(call))) return { key: 'raw@' + call.start, id: a || call.name };
  if (category === 'biomes') return { key: JSON.stringify([a, b]), id: a + ' / ' + b };
  if (category === 'mobs' && call.name === 'addMob') {
    const id = argument(call, 2);
    return { key: id, id };
  }
  if (category === 'groups') {
    const group = call.name === 'addGroup' || call.name === 'addToGroup';
    const id = call.name === 'addGroup' ? b : a;
    return { key: (group ? 'group/' : 'tab/') + id, id: (group ? 'group/' : 'tab/') + id };
  }
  if (!args.length || !a) return { key: 'record@' + call.start, id: call.name };
  return { key: a, id: a };
}

const entityNames = new Map(entityReferences.map(entity => [entity.entityId, entity]));
function literalLocation(call: BestiaryCall): Page['location'] {
  if (!call.editable) return undefined;
  const count = call.name === 'addDimension' ? 1 : call.name === 'addBiome' ? 2 : call.name === 'addMob' ? 3 : 0;
  if (!count || Array.from({length: count}, (_, i) => call.args[i]).some(arg => arg?.kind !== 'string' || !arg.text?.trim())) return undefined;
  return { world: argument(call, 0), ...(count > 1 ? { biome: argument(call, 1) } : {}) };
}
function buildBook(source: string): Book {
  const byCategory = new Map<Category, Map<string, Page>>();
  let known = 0, unknown = 0, opaque = 0;
  const calls = scanBestiary(source);
  for (const call of calls) {
    const command = commandByName.get(call.name);
    if (!command) { unknown++; continue; }
    known++;
    if (!call.editable) opaque++;
    const category = command.category;
    let group = byCategory.get(category);
    if (!group) { group = new Map(); byCategory.set(category, group); }
    const { key, id } = identity(call, category);
    let page = group.get(key);
    if (!page) {
      page = { key, id, category, name: id, description: '', records: [] };
      group.set(key, page);
    }
    page.records.push(call);
    if (category === 'worlds' || category === 'biomes') page.location ??= literalLocation(call);
    if (!call.editable) continue;
    // A title/summary is an authored value in the document, not a computed
    // in-game property or an assertion that the record exists at runtime.
    const nameAt = ['addDimension', 'addChest', 'addTrader', 'addTraderMarket', 'addTab', 'addArticle', 'setMobName'].includes(call.name) ? 1 :
      ['addBiome', 'addGroup'].includes(call.name) ? 2 : -1;
    const descAt = ['setMobDescription', 'setMobLore', 'addItem', 'addArticleText'].includes(call.name) ? 1 :
      ['addChest', 'addTrader', 'addTraderMarket'].includes(call.name) ? 3 : -1;
    if (nameAt >= 0 && argument(call, nameAt)) { page.name = argument(call, nameAt); page.authoredName = true; }
    // Keep an actual excerpt for the index, while preserving all source
    // records (including repeated overrides) in the selected page.
    if (descAt >= 0 && !page.description) page.description = argument(call, descAt);
  }
  function referencePage(category: 'worlds' | 'biomes', location: NonNullable<Page['location']>, call: BestiaryCall) {
    let group = byCategory.get(category);
    if (!group) { group = new Map(); byCategory.set(category, group); }
    const key = category === 'worlds' ? location.world : JSON.stringify([location.world, location.biome]);
    const id = category === 'worlds' ? location.world : location.world + ' / ' + location.biome;
    let page = group.get(key);
    if (!page) {
      page = { key, id, name: category === 'worlds' ? location.world : location.biome!, category, description: '', records: [], references: [], location };
      group.set(key, page);
    }
    if (!page.records.length) page.references?.push(call);
  }
  for (const call of calls) {
    if (call.name !== 'addBiome' && call.name !== 'addMob') continue;
    const loc = literalLocation(call);
    if (!loc) continue;
    referencePage('worlds', {world: loc.world}, call);
    if (call.name === 'addMob') referencePage('biomes', loc, call);
  }
  const pages = new Map<Category, Page[]>();
  byCategory.forEach((value, category) => pages.set(category, Array.from(value.values())));
  return { pages, known, unknown, opaque };
}

function iconReference(raw: string): string | null {
  // A sprite identifies an actual item stack; quantity is not identity.
  // Leave NBT/alternatives/opaque expressions to the exact raw record.
  return raw.match(/^(<[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+(?::[0-9*]+)?>)(?:\s*\*\s*\d+)?$/)?.[1] ?? null;
}

function PageIcon({raw, fallback, renderIcon, lang}: {raw?: string; fallback:string; renderIcon?:IconRenderer;lang:Lang}) {
  const ref = raw && iconReference(raw);
  const icon = ref ? renderIcon?.(ref) : null;
  return <span className="bookp-item-icon" title={raw ? (icon ? raw : (lang==='ru'?'Нет иконки: ':'No sprite: ')+raw) : (lang==='ru'?'Значок раздела':'Section symbol')}>{icon || <span aria-hidden="true">{fallback}</span>}</span>;
}
function pageItem(page: Page): string | undefined {
  const fields: Record<string, number> = {addDimension:2,addBiome:3,addItem:0,addChest:2,addTab:2,addGroup:3,addArticle:2,setMobIcon:1};
  for (const call of page.records) {
    const pos = fields[call.name];
    if (pos !== undefined && call.args[pos]?.kind === 'item') return call.args[pos].raw;
  }
}
const mcColors:Record<string,string>={'0':'#000000','1':'#0000aa','2':'#00aa00','3':'#00aaaa','4':'#aa0000','5':'#aa00aa','6':'#ffaa00','7':'#aaaaaa','8':'#555555','9':'#5555ff','a':'#55ff55','b':'#55ffff','c':'#ff5555','d':'#ff55ff','e':'#ffff55','f':'#ffffff'};
function GameText({text}:{text:string}) {
  const tokens=text.split(/(§[0-9a-fklmnor])/gi);
  let style:React.CSSProperties={};
  return <>{tokens.map((part,i)=>{
    if(/^§[0-9a-fklmnor]$/i.test(part)){
      const code=part[1].toLowerCase();
      if(mcColors[code])style={color:mcColors[code]};
      else if(code==='r')style={};
      else if(code==='l')style={...style,fontWeight:700};
      else if(code==='o')style={...style,fontStyle:'italic'};
      else if(code==='n'||code==='m')style={...style,textDecoration:[style.textDecoration,code==='n'?'underline':'line-through'].filter(Boolean).join(' ')};
      return null;
    }
    return <span key={i} style={style}>{part}</span>;
  })}</>;
}
function GameArticleRecord({call,lang}:{call:BestiaryCall;lang:Lang}) {
  if(!call.editable)return <code>{call.name}({call.args.map(a=>a.raw).join(', ')})</code>;
  const text=argument(call,1);
  if(call.name==='addArticleHeading')return <h4 className="bookp-game-heading"><GameText text={text}/></h4>;
  if(call.name==='addArticleText')return <p className="bookp-game-paragraph"><GameText text={text}/></p>;
  if(call.name==='addArticleImage') {
    const href=trustedSourceLink(text);
    const valid=href&&new URL(href).hostname==='static.cubixworld.net';
    const position=['left','right','center','full'].includes(argument(call,2))?argument(call,2):'center';
    const width=Number(argument(call,3)),height=Number(argument(call,4));
    if(!valid)return <p className="bookp-game-paragraph">{lang==='ru'?'Изображение: недопустимый источник':'Image: unsupported source'}</p>;
    const percent=position==='full'?100:width>0?Math.min(100,width/129*100):position==='left'||position==='right'?40:100;
    return <figure className={'bookp-game-picture bookp-game-picture-'+position} style={{width:percent+'%'}}>
      <img src={href} alt={argument(call,5)} style={{maxHeight:height>0?Math.min(152,height)*2+'px':undefined}} loading="lazy" referrerPolicy="no-referrer"/>
      {argument(call,5)&&<figcaption><GameText text={argument(call,5)}/></figcaption>}
    </figure>;
  }
  return null;
}
// Explicit page breaks are authoritative; automatic wrapping is a browser approximation.
function gameArticlePages(records:BestiaryCall[]):BestiaryCall[][] {
  const pages:BestiaryCall[][]=[];let current:BestiaryCall[]=[];let used=0;
  const flush=()=>{if(current.length)pages.push(current);current=[];used=0;};
  for(const record of records){
    if(record.name==='addArticle')continue;
    if(record.name==='addArticleBreak'){flush();continue;}
    const size=record.name==='addArticleImage'?8:record.name==='addArticleHeading'?2:Math.max(1,argument(record,1).replace(/§[0-9a-fklmnor]/gi,'').split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/25)),0));
    if((used+size>13||(record.name==='addArticleImage'&&argument(record,2)==='full'))&&current.length)flush();
    current.push(record);used+=size;
    if(record.name==='addArticleImage'&&argument(record,2)==='full')flush();
  }
  flush();return pages.length?pages:[[]];
}
function Record({ call, lang, renderIcon, resolveItemName }: { call: BestiaryCall; lang: Lang;renderIcon?:IconRenderer;resolveItemName?:NameResolver }) {
  const spec = commandByName.get(call.name)!;
  if (!call.editable) {
    return <article className="bookp-record bookp-opaque">
      <b>{spec[lang]}</b>
      <small>{lang === 'ru' ? 'Выражение в исходнике · строка' : 'Source expression · line'} {call.line}</small>
      <code>{call.name}({call.args.map(arg => arg.raw).join(', ')})</code>
    </article>;
  }
  if (call.name === 'addArticleHeading') return <h3 className="bookp-heading"><small>{lang === 'ru' ? 'Подзаголовок' : 'Heading'}</small>{argument(call, 1)}</h3>;
  if (call.name === 'addArticleText') {
    const text=argument(call,1);
    const raw=text.match(/(?:^|\s)ID:\s*(<[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+(?::[0-9*]+)?>)/)?.[1];
    const split=text.match(/^(.*?)(?: Источник: )(https:\/\/[^\s]+)$/s);
    const href=trustedSourceLink(split?.[2]??text);
    const body=split&&href?split[1]:text;
    // View-only formatting. The complete authored paragraph stays in the file.
    const resource=body.match(/^(.+?) — (.+?)\.(?:\s+([\s\S]+))?$/);
    if((raw||split)&&resource) {
      const [,name,status,description]=resource;
      const verified=status==='Официальный источник'||status==='Подтверждено пользователем'||status==='Official source'||status==='Confirmed by user';
      return <details className="bookp-record bookp-world-resource bookp-resource-card">
        <summary className="bookp-resource-row">
          <PageIcon raw={raw} fallback="⛏" renderIcon={renderIcon} lang={lang}/>
          <span className="bookp-resource-main"><strong>{name}</strong><small className={verified?'bookp-resource-confirmed':'bookp-resource-pending'}>{status}</small></span>
          <span className="bookp-resource-chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="bookp-resource-detail">
          {description&&<p>{description}</p>}
          {split&&href&&<a href={href} title={split[2]} target="_blank" rel="noopener noreferrer">{lang==='ru'?'Источник ↗':'Source ↗'}</a>}
        </div>
      </details>;
    }
    if(raw||split) return <article className="bookp-record bookp-world-resource">
      <div className="bookp-location"><PageIcon raw={raw} fallback="⛏" renderIcon={renderIcon} lang={lang}/><p>{body}</p></div>
      {split&&href&&<a href={href} title={split[2]} target="_blank" rel="noopener noreferrer">{lang==='ru'?'Источник ↗':'Source ↗'}</a>}
    </article>;
    return <p className="bookp-paragraph">{href?<a href={href} target="_blank" rel="noopener noreferrer">{text}</a>:text}</p>;
  }
  if (call.name === 'addArticleBreak') return <div className="bookp-pagebreak"><span>◆ {lang === 'ru' ? 'Разрыв страницы' : 'Page break'}</span></div>;
  return <article className="bookp-record">
    <div className="bookp-record-head"><span>{({setMobHealth:"♥ ",setMobAttack:"⚔ ",addMobDrop:"💎 ",setMobTime:"☀ ",setMobHeight:"↕ "} as Record<string,string>)[call.name]}{spec[lang]}</span><small>{lang === 'ru' ? 'стр.' : 'L'} {call.line}</small></div>
    {!!call.args.length && <dl className="bookp-data">
      {call.args.map((arg, index) => {
        if (arg.kind === 'null') return null;
        const field = spec.fields[index];
        const value = argument(call, index);
        const ref=arg.kind==='item'?iconReference(arg.raw):null;
        const itemName=ref?resolveItemName?.(ref):null;
        return <div key={index}><dt>{field ? field[lang] : (lang === 'ru' ? 'Аргумент ' : 'Argument ') + (index + 1)}</dt>
          <dd className={arg.kind === 'item' ? 'bookp-code bookp-item-value' : ''}>{arg.kind === "item" && <PageIcon raw={arg.raw} fallback="◇" renderIcon={renderIcon} lang={lang}/>}<span>{itemName&&<strong className="bookp-catalog-name">{itemName}</strong>}{value || (lang === 'ru' ? '(пустая строка)' : '(empty string)')}</span></dd></div>;
      })}
    </dl>}
  </article>;
}

function useSinglePage() {
  const [single, setSingle] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 720px)');
    const change = () => setSingle(media.matches);
    change();
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  return single;
}

function Leaf({ side, children, number }: { side: 'left' | 'right' | 'single'; children: React.ReactNode; number?: number }) {
  return <section className={'bookp-sheet bookp-' + side}>
    <div className="bookp-sheet-ornament" aria-hidden="true">❦</div>
    <div className="bookp-sheet-content">{children}</div>
    {number != null && <footer className="bookp-folio" aria-hidden="true">— {number} —</footer>}
  </section>;
}

export function BookPreview({ source, filename, lang, onEdit, renderIcon, resolveItemName }: Props) {
  const ru = lang === 'ru';
  const single = useSinglePage();
  const book = useMemo(() => buildBook(source), [source]);
  const firstCategory = categories.find(([cat]) => book.pages.get(cat)?.length)?.[0];
  const featured = firstCategory ? book.pages.get(firstCategory)?.[0] : undefined;
  const totalEntries = Array.from(book.pages.values()).flat().filter(page => page.records.length).length;
  const referenceEntries = Array.from(book.pages.values()).flat().filter(page => !page.records.length).length;
  function catalogEntity(page:Page) { return page.category==='mobs' && page.key===page.id && !page.authoredName && page.records.some(c=>c.editable && c.args[c.name==='addMob'?2:0]?.kind==='string') ? entityNames.get(page.id) : undefined; }
  const referenceLabel = ru?'Из связи':'From reference';
  const catalogLabel = (page:Page)=>catalogEntity(page)?.source==='battlePass' ? (ru?'Каталог: боевой пропуск':'Catalog: battle pass') : (ru?'Каталог: список ограничений спавнера':'Catalog: spawner restrictions');
  function displayName(page:Page):string {
    const ref=page.category==='items'?iconReference(page.id):null;
    return (ref&&resolveItemName?.(ref))||catalogEntity(page)?.name[lang]||page.name;
  }
  const [category, setCategory] = useState<Category | null>(null);
  const [query, setQuery] = useState('');
  const [context, setContext] = useState<{world:string;biome?:string}|null>(null);
  const [mobDetails,setMobDetails] = useState(false);
  const [entryKey, setEntryKey] = useState<string | null>(null);
  const [listPage, setListPage] = useState(0);
  const [detailPage, setDetailPage] = useState(0);
  const [gameView,setGameView]=useState(true);
  // The article is a real entry in the same parsed draft, not a second dataset.
  const worldGuide=(page:Page)=>{
    if(page.category!=='worlds') return undefined;
    const id=literalDimensionId(page.records);
    if(id===undefined) return undefined;
    const article=book.pages.get('articles')?.find(p=>p.key===resourceArticleId(id));
    return article?.records.some(c=>c.name==='addArticle'&&c.editable&&c.args[0]?.kind==='string')?article:undefined;
  };
  const guideWorlds=(book.pages.get('worlds')??[]).filter(page=>worldGuide(page));
  const section = categories.find(([cat]) => cat === category);
  const spawnArticles=(book.pages.get('articles')??[]).filter(page=>/^cubix_biome_spawn_\d+$/.test(page.key)&&page.records.some(c=>c.name==='addArticle'&&c.editable));
  // These are actual articles in the same source, not invented world-biome bindings.
  const biomeRegistryPages=spawnArticles.map(page=>({...page,category:'biomes' as const,spawnRegistry:true}));
  const allPages = category==='biomes'&&!context ? [...biomeRegistryPages,...(book.pages.get('biomes')??[])] : category ? book.pages.get(category) ?? [] : [];
  const pages = allPages.filter(page => {
    if (!context) return true;
    if (category==='biomes') return page.location?.world===context.world;
    if (category==='mobs' && context.biome!=null) return page.records.some(call=>call.name==='addMob'&&literalLocation(call)?.world===context.world&&literalLocation(call)?.biome===context.biome);
    return true;
  });
  const worldPage = context ? book.pages.get('worlds')?.find(page=>page.key===context.world) : undefined;
  const worldArticle=worldPage?worldGuide(worldPage):undefined;
  const biomePage = context?.biome!=null ? book.pages.get('biomes')?.find(page=>page.key===JSON.stringify([context.world,context.biome])) : undefined;
  const needle = query.trim().toLocaleLowerCase();
  const shown = useMemo(() => pages.filter(page => !needle ||
    [displayName(page), page.name, page.id, page.description, ...page.records.flatMap(call =>
      [call.name, commandByName.get(call.name)?.[lang] ?? '', ...call.args.map(arg => arg.text ?? arg.raw)]
    )].some(value => value.toLocaleLowerCase().includes(needle))), [pages, needle, lang, resolveItemName]);
  const selected = pages.find(page => page.key === entryKey);
  const spreadCapacity = single ? 6 : 12;
  const isMob = selected?.category==='mobs';
  const gameArticle=(selected?.category==='articles'||selected?.spawnRegistry)&&gameView;
  const gameLeaves=gameArticle?gameArticlePages(selected!.records):[];
  const conditionNames = ['addMob','setMobTime','setMobHeight'];
  const mobRecords = isMob ? selected!.records.filter(call => mobDetails ? !conditionNames.includes(call.name) : conditionNames.includes(call.name)) : [];
  const selectedRecords = isMob ? mobRecords : selected?.references ?? selected?.records ?? [];
  const recordCapacity = isMob ? 6 : single ? 4 : 8;
  const listCount = Math.max(1, Math.ceil(shown.length / spreadCapacity));
  const detailCount = gameArticle?Math.max(1,Math.ceil(gameLeaves.length/(single?1:2))):Math.max(1, Math.ceil(selectedRecords.length / recordCapacity));
  const listIndex = Math.min(listPage, listCount - 1);
  const detailIndex = Math.min(detailPage, detailCount - 1);
  const viewPages = shown.slice(listIndex * spreadCapacity, (listIndex + 1) * spreadCapacity);
  const viewRecords = selectedRecords.slice(detailIndex * recordCapacity, (detailIndex + 1) * recordCapacity);

  function resetPage() { setQuery(''); setEntryKey(null); setListPage(0); setDetailPage(0); setMobDetails(false); }
  function openSection(next: Category) { setCategory(next); setContext(null); resetPage(); }
  function home() { setCategory(null); setContext(null); resetPage(); }
  function showWorld(world:string) { setCategory('biomes'); setContext({world}); resetPage(); }
  function showWorldResources(world:Page) {
    const article=worldGuide(world);
    if(!article) return;
    resetPage();setContext({world:world.key});setCategory('articles');setEntryKey(article.key);
  }
  function showBiome(world:string, biome:string) { setCategory('mobs'); setContext({world,biome}); resetPage(); }
  function openEntry(page: Page, detailsOnly = false) {
    if(!detailsOnly && page.category==='worlds' && page.location) {showWorld(page.location.world);return;}
    if(!detailsOnly && page.category==='biomes' && page.location?.biome) {showBiome(page.location.world,page.location.biome);return;}
    setCategory(page.category); setEntryKey(page.key); setDetailPage(0); setMobDetails(false);
  }
  function backToList() {
    if (category==='articles'&&context) showWorld(context.world);
    else if (selected) { setEntryKey(null); setDetailPage(0); setMobDetails(false); }
    else if (context?.biome!=null) showWorld(context.world);
    else if (context) openSection('worlds');
    else home();
  }
  function changePage(delta: number) {
    if (!category) {
      if (delta > 0) openSection(firstCategory ?? 'worlds');
      return;
    }
    if (selected) {
      if (delta < 0 && detailIndex === 0) backToList();
      else setDetailPage(Math.max(0, Math.min(detailCount - 1, detailIndex + delta)));
    } else {
      if (delta < 0 && listIndex === 0) backToList();
      else setListPage(Math.max(0, Math.min(listCount - 1, listIndex + delta)));
    }
  }

  const sectionName = biomePage?.name ?? context?.biome ?? worldPage?.name ?? context?.world ?? section?.[ru ? 2 : 3] ?? (ru ? 'Оглавление' : 'Contents');
  const cover = <div className="bookp-frontispiece">
    <div className="bookp-badge"><span aria-hidden="true">✦</span> CUBIXWORLD <span aria-hidden="true">✦</span></div>
    <div className="bookp-emblem" aria-hidden="true"><div>📖</div></div>
    <h2>{ru ? 'Бестиарий' : 'Bestiary'}</h2>
    <p className="bookp-subtitle">{ru ? 'Иллюстрированный справочник мира' : 'Illustrated world field guide'}</p>
    <div className="bookp-rule" aria-hidden="true"><span>◆</span></div>
    <div className="bookp-tally"><span><strong>{totalEntries}</strong>{ru ? 'записей черновика' : 'draft entries'}</span><span><strong>{book.known}</strong>{ru ? 'команд' : 'commands'}</span>{!!referenceEntries&&<span><strong>{referenceEntries}</strong>{ru?'записей из связей':'reference entries'}</span>}</div>
    {featured ? <div className="bookp-featured"><small>{featured.references ? referenceLabel : (ru ? 'Первая запись' : 'First draft entry')}</small><h3>{displayName(featured)}</h3>
      <button type="button" onClick={() => openEntry(featured)}>{ru ? 'Открыть' : 'Read'} →</button></div>
      : <div className="bookp-featured"><h3>{ru ? 'Чистая страница' : 'A blank page'}</h3>{onEdit&&<button type="button" onClick={onEdit}>{ru ? 'Добавить записи' : 'Add entries'}</button>}</div>}
  </div>;
  const contents = <nav className="bookp-contents" aria-label={ru ? 'Разделы предпросмотра' : 'Preview sections'}>
    <div className="bookp-overline">{ru ? 'СОДЕРЖАНИЕ' : 'TABLE OF CONTENTS'}</div>
    <h3>{ru ? 'Главы книги' : 'Chapters'}</h3>
    {categories.map(([id, emoji, r, e], index) => <button type="button" key={id} onClick={() => openSection(id)}>
      <span className="bookp-chapter-no" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <span className="bookp-chapter-icon" aria-hidden="true">{emoji}</span>
      <strong>{ru ? r : e}</strong><span className="bookp-dots" aria-hidden="true"/>
      <small>{book.pages.get(id)?.length ?? 0}{id==='biomes'&&spawnArticles.length>0&&<span> · {spawnArticles.length} {ru?'спавн':'spawn'}</span>}{id==='worlds'&&guideWorlds.length>0&&<span> · ⛏ {guideWorlds.length}</span>}</small><span aria-hidden="true">›</span>
    </button>)}
  </nav>;
  const listHeading = (continued = false) => <div className="bookp-chapter-heading">
    <div className="bookp-overline">{ru ? 'ГЛАВА' : 'CHAPTER'} {section ? String(categories.indexOf(section) + 1).padStart(2, '0') : ''}</div>
    <h3><span aria-hidden="true">{section?.[1]}</span> {sectionName}{continued && <small>{ru ? 'Продолжение' : 'Continued'}</small>}</h3>
    {!continued && worldArticle && worldPage && <div className="bookp-world-overview">
      <small>{ru?'Статья из текущей книги':'Article in the current book'}</small>
      <button type="button" className="bookp-mob-toggle" onClick={()=>showWorldResources(worldPage)}>{ru?'⛏ Ресурсы мира':'⛏ World resources'}</button>
    </div>}
    {!continued && <label className="bookp-search"><span className="bookp-sr-only">{ru ? 'Поиск в этом разделе' : 'Search this section'}</span>
      <input type="search" value={query} onChange={event => { setQuery(event.target.value); setListPage(0); }} placeholder={ru ? 'Найти запись…' : 'Find an entry…'}/>
    </label>}
    {!continued && <p className="bookp-index-count">{ru ? 'Записей в разделе:' : 'Section entries:'} {shown.length} / {pages.length}</p>}
  </div>;
  const listing = (entries: Page[], coverLeft = false) => <div className="bookp-list">
    {entries.map((page, i) => <div key={page.key} className="bookp-list-line"><button type="button" className="bookp-list-row" onClick={() => openEntry(page)}>
      <span className="bookp-entry-number" aria-hidden="true">{String(listIndex * spreadCapacity + i + 1 + (!single && !coverLeft ? spreadCapacity / 2 : 0)).padStart(2, '0')}</span>
      <PageIcon raw={pageItem(page)} fallback={section?.[1]??'◇'} renderIcon={renderIcon} lang={lang}/>
      <span className="bookp-entry-info"><strong>{displayName(page)}</strong>
        <small>{displayName(page) !== page.id && <>{page.id} · </>}{page.references ? referenceLabel : <>{ru ? 'Команд:' : 'Commands:'} {page.records.length}</>}{page.spawnRegistry&&<> · {ru?'Реестр спавна · мир не подтверждён':'Spawn registry · world unverified'}</>}{catalogEntity(page)&&<> · {catalogLabel(page)}</>}{worldGuide(page)&&<> · ⛏ {ru?'Ресурсы':'Resources'}</>}</small>
        {!!page.description && <span className="bookp-excerpt">{page.description}</span>}
      </span><span className="bookp-row-arrow" aria-hidden="true">›</span></button>
      {worldGuide(page)&&<button type="button" className="bookp-inspect" aria-label={(ru?'Ресурсы мира: ':'World resources: ')+page.name} onClick={()=>showWorldResources(page)}>⛏</button>}{['worlds','biomes'].includes(page.category)&&<button type="button" className="bookp-inspect" aria-label={(ru?'Сведения: ':'Details: ')+page.name} onClick={()=>openEntry(page,true)}>ⓘ</button>}</div>)}
    {!entries.length && coverLeft && <p className="bookp-empty">{needle ? (ru ? 'Совпадений нет.' : 'No matches.') :
      (ru ? 'В этом разделе пока нет записей.' : 'This section has no draft entries yet.')}</p>}
  </div>;
  const entryHeading = (continued = false) => <div className="bookp-entry-heading">
    <div className="bookp-overline">{selected?.references ? referenceLabel : (ru ? 'СТРАНИЦА ЧЕРНОВИКА' : 'DRAFT PAGE')} · {selected?.records.length ?? 0}{selected?.references && <p>{ru?'Нет объявления в черновике; ниже исходные связи.':'No declaration in draft; source references below.'}</p>}</div>
    <h3>{continued ? (ru ? 'Подробности' : 'Details') : <><span aria-hidden="true">{section?.[1]}</span> {selected?displayName(selected):''}</>}</h3>
    {!continued && selected && displayName(selected) !== selected.id && <code>{selected.id}</code>}
  </div>;
  const recordList = (records: BestiaryCall[]) => <div className="bookp-records">{records.map(call => {
    if(call.editable&&(call.name==='addToTab'||call.name==='addToGroup')&&call.args[1]?.kind==='string'){
      const id=argument(call,1);
      const article=id.startsWith('article/')?book.pages.get('articles')?.find(page=>page.key===id.slice(8)):undefined;
      if(article)return <article key={call.start} className="bookp-record"><div className="bookp-location"><PageIcon raw={pageItem(article)} fallback="📜" renderIcon={renderIcon} lang={lang}/><button type="button" onClick={()=>openEntry(article)}>{displayName(article)}</button></div><small>{commandByName.get(call.name)?.[lang]} · {ru?'Статья из этой книги':'Article in this book'}</small></article>;
    }
    return <Record key={call.start} call={call} lang={lang} renderIcon={renderIcon} resolveItemName={resolveItemName}/>;
  })}</div>;
  const portrait = selected && <div className="bookp-portrait-page">
    <div className="bookp-overline">{ru?'СУЩНОСТЬ':'ENTITY'}</div>
    <div className="bookp-portrait-frame">
      <span className="bookp-portrait-corner" aria-hidden="true">✦</span>
      <PageIcon raw={pageItem(selected)} fallback="🐾" renderIcon={renderIcon} lang={lang}/>
      <span className="bookp-portrait-corner" aria-hidden="true">✦</span>
    </div>
    <h3>{displayName(selected)}</h3>
    {catalogEntity(selected)&&<p>{catalogLabel(selected)}</p>}
    <code>{selected.id}</code>
    <p>{pageItem(selected)?(ru?'Значок из черновика, не 3D-модель.':'Draft item icon, not a 3D model.'):(ru?'3D-модель или портрет недоступны.':'No 3D model or portrait available.')}</p>
  </div>;
  const mobFacts = <div className="bookp-mob-facts">
    {viewRecords.map(call=>{
      if(!mobDetails&&call.name==='addMob'&&literalLocation(call)){
        const world=argument(call,0),biome=argument(call,1);
        const authoredWorld=book.pages.get('worlds')?.find(p=>p.key===world);
        const authoredBiome=book.pages.get('biomes')?.find(p=>p.key===JSON.stringify([world,biome]));
        return <article className="bookp-record" key={call.start}>
          <div className="bookp-record-head">{ru?'🌍 Связь в черновике':'🌍 Draft location reference'}</div>
          <div className="bookp-location"><PageIcon raw={authoredWorld&&pageItem(authoredWorld)}fallback="🌍" renderIcon={renderIcon} lang={lang}/>
            <button type="button" onClick={()=>showWorld(world)}>{authoredWorld?.name??world}</button></div>
          <div className="bookp-location"><PageIcon raw={authoredBiome&&pageItem(authoredBiome)}fallback="🌿" renderIcon={renderIcon} lang={lang}/>
            <button type="button" onClick={()=>showBiome(world,biome)}>{authoredBiome?.name??biome}</button></div>
          {!!argument(call,3)&&<code>{argument(call,3)}</code>}
        </article>;
      }
      return <Record key={call.start} call={call} lang={lang} renderIcon={renderIcon} resolveItemName={resolveItemName}/>;
    })}
    {!viewRecords.length&&<p className="bookp-empty">{ru?'Нет записей в черновике.':'No records in this draft.'}</p>}
  </div>;
  const mobRight = <><div className="bookp-entry-heading"><div className="bookp-overline">{ru?'СУЩНОСТЬ':'ENTITY'} · {selected?.id}</div>
    <h3>{mobDetails?(ru?'Детали':'Details'):(ru?'Условия появления':'Spawn conditions')}</h3></div>
    {mobFacts}
    <button className="bookp-mob-toggle" type="button" onClick={()=>{setMobDetails(v=>!v);setDetailPage(0);}}>{mobDetails?(ru?'Условия':'Conditions'):(ru?'Детали':'Details')}</button>
  </>;
  const physicalPage = selected ? detailIndex : listIndex;
  const flipKey = [category ?? 'home', context?.world, context?.biome, entryKey ?? 'index', physicalPage, single, mobDetails, gameView].join('/');
  let sheets: React.ReactNode;
  if (!category) {
    sheets = single ? <Leaf side="single" number={1}>{cover}{contents}</Leaf> : <>
      <Leaf side="left" number={1}>{cover}</Leaf><Leaf side="right" number={2}>{contents}</Leaf>
    </>;
  } else if (gameArticle) {
    const page=(i:number)=><div className="bookp-game-content">{gameLeaves[i]?.map(call=><GameArticleRecord key={call.start} call={call} lang={lang}/>)}</div>;
    const heading=<h3 className="bookp-game-title">{selected?.name}</h3>;
    sheets=single?<Leaf side="single" number={detailIndex+1}>{heading}{page(detailIndex)}</Leaf>:<>
      <Leaf side="left" number={detailIndex*2+1}>{heading}{page(detailIndex*2)}</Leaf>
      <Leaf side="right" number={detailIndex*2+2}>{page(detailIndex*2+1)}</Leaf>
    </>;
  } else if (isMob) {
    sheets=single?<Leaf side="single" number={detailIndex+1}>{portrait}{mobRight}</Leaf>:<><Leaf side="left" number={detailIndex*2+1}>{portrait}</Leaf><Leaf side="right" number={detailIndex*2+2}>{mobRight}</Leaf></>;
  } else if (selected) {
    sheets = single ? <Leaf side="single" number={detailIndex + 1}>{entryHeading()}{recordList(viewRecords)}</Leaf> : <>
      <Leaf side="left" number={detailIndex * 2 + 1}>{entryHeading()}{recordList(viewRecords.slice(0, recordCapacity / 2))}</Leaf>
      <Leaf side="right" number={detailIndex * 2 + 2}>{entryHeading(true)}{recordList(viewRecords.slice(recordCapacity / 2))}</Leaf>
    </>;
  } else {
    sheets = single ? <Leaf side="single" number={listIndex + 1}>{listHeading()}{listing(viewPages, true)}</Leaf> : <>
      <Leaf side="left" number={listIndex * 2 + 1}>{listHeading()}{listing(viewPages.slice(0, spreadCapacity / 2), true)}</Leaf>
      <Leaf side="right" number={listIndex * 2 + 2}>{listHeading(true)}{listing(viewPages.slice(spreadCapacity / 2))}</Leaf>
    </>;
  }

  return <section className="bookp" aria-label={ru ? 'Просмотр бестиария' : 'Bestiary preview'}>
    <header className="bookp-titlebar">
      <span className="bookp-title-icon" aria-hidden="true">📖</span>
      <div className="bookp-title-file"><strong>{ru ? 'Бестиарий' : 'Bestiary'}</strong><small>{filename}</small></div>
      <nav className="bookp-crumbs" aria-label={ru ? 'Навигация по книге' : 'Book navigation'}>
        <button type="button" onClick={home} disabled={!category}>⌂ {ru ? 'Оглавление' : 'Contents'}</button>
        {context&&<><span aria-hidden="true">›</span><button type="button" onClick={()=>showWorld(context.world)}>{worldPage?.name??context.world}</button></>}
        {category && <><span aria-hidden="true">›</span><button type="button" onClick={backToList} disabled={!selected&&!context}>{context&&category==='articles'?(ru?'Ресурсы мира':'World resources'):context?.biome?(biomePage?.name??context.biome):section?.[ru?2:3]??sectionName}</button></>}
      </nav>
      {onEdit&&<button className="bookp-edit" type="button" onClick={onEdit}>✎ {ru ? 'Редактировать' : 'Edit book'}</button>}
    </header>
    {(selected?.category==='articles'||selected?.spawnRegistry)&&<div className="bookp-article-mode"><button type="button" aria-pressed={gameView} onClick={()=>{setGameView(true);setDetailPage(0);}}>{ru?'🎮 Вид в игре':'🎮 In-game view'}</button><button type="button" aria-pressed={!gameView} onClick={()=>{setGameView(false);setDetailPage(0);}}>{ru?'📚 Удобный просмотр':'📚 Reading view'}</button><small>{gameView?(ru?'Текст и формат мода; перенос строк приблизительный.':'Mod text and formatting; wrapping is approximate.'):(ru?'Удобное оформление сайта.':'Website reading layout.')}</small></div>}
    <div className={'bookp-volume' + (single ? ' bookp-single-volume' : '')}>
      <div className="bookp-cover-corner bookp-tl" aria-hidden="true"/><div className="bookp-cover-corner bookp-tr" aria-hidden="true"/>
      <div className="bookp-cover-corner bookp-bl" aria-hidden="true"/><div className="bookp-cover-corner bookp-br" aria-hidden="true"/>
      <div className={'bookp-spread' + (single ? ' bookp-single-spread' : '')} key={flipKey} aria-label={selected ? (ru ? 'Страница предпросмотра' : 'Preview page') : undefined} role={selected ? 'region' : undefined}>
        {sheets}
        {!single && <div className="bookp-spine" aria-hidden="true"/>}
      </div>
      <div className="bookp-flips">
        <button type="button" onClick={() => changePage(-1)} disabled={!category} aria-label={ru ? 'Предыдущая страница' : 'Previous page'}>◀ <span>{ru ? 'Назад' : 'Back'}</span></button>
        <span aria-live="polite">{category ? (selected ? (detailIndex + 1) + ' / ' + detailCount : (listIndex + 1) + ' / ' + listCount) : (ru ? 'Оглавление' : 'Contents')}</span>
        <button type="button" onClick={() => changePage(1)} disabled={!!category && (selected ? detailIndex + 1 >= detailCount : listIndex + 1 >= listCount)} aria-label={ru ? 'Следующая страница' : 'Next page'}><span>{ru ? 'Далее' : 'Next'}</span> ▶</button>
      </div>
    </div>
    <p className="bookp-disclaimer">
      {ru ? 'Предпросмотр записей черновика, не содержимого игры. Автогенерация, скрытие и удаление в игре не выполняются.' :
        'Preview of draft records, not game contents. Automatic content, hiding and removal are not evaluated.'}
      {!!book.unknown && <span>{ru ? 'Неизвестных команд:' : 'Unknown commands:'} {book.unknown}</span>}
      {!!book.opaque && <span>{ru ? 'Записей с выражениями:' : 'Expression records:'} {book.opaque}</span>}
    </p>
  </section>;
}
