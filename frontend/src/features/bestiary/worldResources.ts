import rows from './worldResources.json';
import { appendCall, quoteString, scanBestiary, type BestiaryCall } from './script';

export type Resource = {name:string;raw:string|null;status:string;source:string;note?:string};
export type WorldResources = {dimensionId:number;name:string;provider:string;description:string;resources:Resource[];source:string};
const worlds = new Map<number, WorldResources>(rows.map(row => [row.dimensionId, row]));
// Reference source only for explicit import. The book never reads this catalogue.
import { literalDimensionId, resourceArticleId, trustedSourceLink } from './worldGuideIdentity';
export { trustedSourceLink } from './worldGuideIdentity';
export function findWorldResources(server:string|undefined, records:BestiaryCall[]):WorldResources|undefined {
  if(server!=='hitech') return undefined;
  const id=literalDimensionId(records);
  return id===undefined?undefined:worlds.get(id);
}
export function resourceStatus(status:string,ru:boolean):string {
  const labels:Record<string,[string,string]> = {
    documented:['Официальный источник','Official source'],
    official:['Официальный источник','Official source'],
    standard:['Стандартная генерация мода','Standard mod generation'],
    default:['Стандартная генерация мода','Standard mod generation'],
    candidate:['Возможная генерация (не проверено на сервере)','Candidate (not verified on server)'],
    default_candidate:['Стандартная генерация · сервер не проверен','Default generation · server not verified'],
    provider_based_candidate:['Кандидат по классу провайдера · не проверено','Provider-based candidate · not verified'],
    user_confirmed_family_candidate:['Группа подтверждена пользователем · точный вариант не проверен','Family confirmed by user · exact variant not verified'],
    vanilla_default_candidate:['Vanilla · стандартная генерация, не проверено','Vanilla default · not verified'],
    mod_default_candidate:['Мод · стандартная генерация, не проверено','Mod default · not verified'],
    official_mod_default_candidate:['Документация мода · условная генерация','Mod documentation · conditional generation'],
    conditional_mod_material:['Условная генерация мода · не проверено','Conditional mod generation · not verified'],
    upstream_only_unverified_backport:['Кандидат из оригинального мода · порт не проверен','Upstream candidate · backport not verified'],
    user_confirmed:['Подтверждено пользователем','Confirmed by user'],
    user:['Подтверждено пользователем','Confirmed by user'],
  };
  return (labels[status]??['Статус не подтверждён','Status unknown'])[ru?0:1];
}

// Export as documented CubixBestiary article commands, preserving every authored byte.
// Reference text is never represented as a runtime generation rule.
export function planResourceArticles(server:string, source:string) {
  const calls=scanBestiary(source);
  const groups=new Map<string,BestiaryCall[]>();
  for(const call of calls) {
    if(call.name!=='addDimension'||call.args[0]?.kind!=='string') continue;
    const key=call.args[0].text!;
    const group=groups.get(key)??[]; group.push(call);groups.set(key,group);
  }
  const occupied=new Set(calls.flatMap(call=>call.args.filter(arg=>arg.kind==='string').map(arg=>arg.text)));
  const seen=new Set<number>();
  const linkIds:string[]=[];
  const tabId='cubix_world_resources';
  const tabCalls=calls.filter(c=>c.name==='addTab'&&c.args[0]?.text===tabId);
  const existingTab=tabCalls.length===1&&tabCalls[0].editable&&tabCalls[0].args[1]?.text==='Ресурсы миров';
  const tabAvailable=existingTab||(!tabCalls.length&&!occupied.has(tabId)&&!occupied.has('tab/'+tabId));
  const articles:{id:string;title:string;world:WorldResources}[]=[];
  for(const group of groups.values()){
    const world=findWorldResources(server,group);
    if(!world||seen.has(world.dimensionId)) continue;
    seen.add(world.dimensionId);
    const id=resourceArticleId(world.dimensionId);
    const actualArticle=calls.some(c=>c.name==='addArticle'&&c.editable&&c.args[0]?.kind==='string'&&c.args[0].text===id);
    const alreadyLinked=calls.some(c=>c.name==='addToTab'&&c.editable&&c.args[0]?.text===tabId&&c.args[1]?.text==='article/'+id);
    if(actualArticle&&tabAvailable&&!alreadyLinked)linkIds.push(id);
    if(occupied.has(id)||occupied.has('article/'+id)) continue;
    const title=group[0].args[1]?.kind==='string' ? group[0].args[1].text! : world.name;
    articles.push({id,title,world});
    if(tabAvailable&&!alreadyLinked)linkIds.push(id);
  }
  return {articles,matched:seen.size,resources:articles.reduce((n,a)=>n+a.world.resources.length,0),linkIds,tabNeeded:tabAvailable&&!existingTab&&linkIds.length>0,tabId};
}
export function appendResourceArticles(server:string, source:string) {
  const {articles,linkIds,tabNeeded,tabId}=planResourceArticles(server,source);
  if(!articles.length&&!linkIds.length) return source;
  const eol=source.match(/\r\n|\n|\r/)?.[0]??'\n';
  const lines:string[]=[];
  const emit=(name:string,...args:string[])=>lines.push('Bestiary.'+name+'('+args.map(quoteString).join(', ')+');');
  // Validate source boundary once with the same safe appender as the editor.
  const first=articles[0];
  const result=first?appendCall(source,'addArticle',[quoteString(first.id),quoteString('Ресурсы: '+first.title),'<minecraft:book>']):tabNeeded?appendCall(source,'addTab',[quoteString(tabId),quoteString('Ресурсы миров'),'<minecraft:book>']):appendCall(source,'addToTab',[quoteString(tabId),quoteString('article/'+linkIds[0])]);
  for(const [index,{id,title,world}] of articles.entries()){
    if(index) lines.push('Bestiary.addArticle('+quoteString(id)+', '+quoteString('Ресурсы: '+title)+', <minecraft:book>);');
    emit('addArticleHeading',id,'Измерение '+world.dimensionId);
    emit('addArticleText',id,world.description);
    emit('addArticleText',id,'Справочные сведения. Точные настройки генерации сервера не проверены; кандидаты не являются гарантией.');
    if(world.resources.length) {
      for(const row of world.resources) {
        emit('addArticleText',id,row.name+' — '+resourceStatus(row.status,true)+'.'+(row.raw?' ID: '+row.raw+'.':' Точный ID неизвестен.')+(row.note?' '+row.note:'')+' Источник: '+row.source);
      }
    } else emit('addArticleText',id,'Точный список ресурсов пока не подтверждён.');
    emit('addArticleHeading',id,'Источники');
    for(const url of new Set([world.source,...world.resources.map(row=>row.source)])) if(trustedSourceLink(url)) emit('addArticleText',id,url);
  }
  if(tabNeeded&&first)lines.push('Bestiary.addTab('+quoteString(tabId)+', '+quoteString('Ресурсы миров')+', <minecraft:book>);');
  for(const id of linkIds.slice(!first&&!tabNeeded?1:0))emit('addToTab',tabId,'article/'+id);
  // Existing article IDs are never modified; only append documented tab links.
  return result+(lines.length?lines.join(eol)+eol:'');
}
