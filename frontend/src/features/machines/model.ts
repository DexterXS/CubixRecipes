import {findBalancedCallEnd} from '../recipe-editor/recipeIngredientRaw';
export type MachineSlotType = 'item'|'fluid'|'number'|'text'|'select'|'list'|'group'|'aspect'|'research';
export type MachineSlotRole = 'input'|'output'|'parameter'|'display';
export type MachineItemValue = {type:'item'|'fluid';code:string;count:number;nbt?:string};
export type MachineValue = MachineItemValue|{code:string;count:number}|string|number|MachineValue[]|null;
export interface MachineSlot {
  id:string; label:string; type:MachineSlotType; role:MachineSlotRole; x:number; y:number; required:boolean;
  defaultValue?:MachineValue; next?:string|null; separator?:string; options?:string[];
}
export interface MachineTemplate {
  id:string; revision:number; modId:string; name:string; description:string;
  machineItem?: {type:'item';code:string;count:1;nbt?:string}|null;
  status:'active'|'archived'; layout:{width:number;height:number}; slots:MachineSlot[];
  adapter:{kind:'verified'|'custom'|'legacy'; template:string; operationId?:string|null; [key:string]:unknown};
}
export interface MachineRecipe {
  id:string; revision:number; templateId:string; templateRevision:number; name:string;
  values:Record<string,MachineValue>; status:'active'|'archived';
}
export type MachineTemplateDraft = Omit<MachineTemplate,'id'|'revision'> & Partial<Pick<MachineTemplate,'id'|'revision'>>;
export type MachineRecipeDraft = Omit<MachineRecipe,'id'|'revision'> & Partial<Pick<MachineRecipe,'id'|'revision'>>;
export interface MachineCatalog {
  schemaVersion:1;revision:number;updatedAt:string|null;templates:MachineTemplate[];recipes:MachineRecipe[];
}
export interface MachineCatalogItem {raw:string;title:string;searchText:string}
export type MachineImport = {templates:MachineTemplate[];recipes:MachineRecipe[];warnings?:string[]};
export type MachinePreview = {code:string;verified:boolean;draftOnly:boolean;format?:'xml'|'zs'|'text';filename?:string;warnings?:string[]};
export const slotNames:Record<MachineSlotType,string>={item:'Предмет',fluid:'Жидкость',number:'Число',text:'Текст',select:'Список выбора',list:'Список значений',group:'Группа / заголовок',aspect:'Аспект',research:'Исследование'};
export const roleNames:Record<MachineSlotRole,string>={input:'Вход',output:'Выход',parameter:'Параметр',display:'Декор'};
export const adapterNames:Record<MachineTemplate['adapter']['kind'],string>={verified:'Документированный формат',custom:'Конструктор · черновик кода',legacy:'Импорт · требует проверки'};

export function blankTemplate():MachineTemplateDraft {
  return {modId:'',name:'',description:'',status:'active',layout:{width:360,height:200},slots:[],adapter:{kind:'custom',template:''}};
}
export function cloneTemplate(value:MachineTemplate):MachineTemplateDraft {
  const {id:_id,revision:_revision,...copy}=JSON.parse(JSON.stringify(value)) as MachineTemplate;
  return {...copy,name:`${copy.name} (копия)`,status:'active'};
}
export function recipeFor(template:MachineTemplate):MachineRecipeDraft{
  const values:Record<string,MachineValue>={};
  for(const slot of template.slots) if(slot.role!=='display'&&slot.defaultValue!==undefined&&slot.defaultValue!==null) values[slot.id]=JSON.parse(JSON.stringify(slot.defaultValue));
  return {templateId:template.id,templateRevision:template.revision,name:'',values,status:'active'};
}
export function isStack(value:MachineValue|undefined):value is MachineItemValue{
  return Boolean(value && !Array.isArray(value) && typeof value==='object' && ((value as MachineItemValue).type==='item'||(value as MachineItemValue).type==='fluid'));
}
export function itemFromRaw(raw:string):MachineItemValue|null{
  // Restrict selection to one literal stack, with the original case, meta and NBT intact.
  const source=raw.trim(),m=source.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+(?::(?:[0-9]+|\*))?)>/);
  if(!m)return null;
  let cursor=m[0].length,nbt:string|undefined;
  if(source.slice(cursor).startsWith('.withTag(')){
    const open=cursor+'.withTag('.length-1,close=findBalancedCallEnd(source,open);
    if(close<0)return null;
    nbt=source.slice(open+1,close).trim();
    if(!nbt.startsWith('{')||!nbt.endsWith('}'))return null;
    cursor=close+1;
  }
  const suffix=source.slice(cursor).trim(),stack=suffix.match(/^\*\s*(\d+)$/);
  if(suffix&&!stack)return null;
  const count=stack?Number(stack[1]):1;
  if(!Number.isSafeInteger(count)||count<1)return null;
  return {type:'item',code:m[1],count,...(nbt?{nbt}:{})};
}
export function itemRaw(value:MachineItemValue):string{return value.type==='item'?`<${value.code}>${value.nbt?'.withTag('+value.nbt+')':''}`:`<liquid:${value.code}>`;}
export function normalizeSearch(s:string):string{return s.trim().toLocaleLowerCase();}
export function itemSearch(items:readonly MachineCatalogItem[],query:string,max=100):MachineCatalogItem[]{
  const q=normalizeSearch(query);
  const words=q.split(/\s+/).filter(Boolean);
  return items.filter(v=>!words.length||words.every(word=>(v.searchText+' '+v.raw+' '+v.title).toLocaleLowerCase().includes(word))).slice(0,max);
}
const MOD_LABELS:Record<string,string>={enderio:'Ender IO',thermalexpansion:'Thermal Expansion',immersiveengineering:'Immersive Engineering',minecraft:'Minecraft',ic2:'IC2',tconstruct:"Tinkers’ Construct"};
export function modTitle(id:string):string{return MOD_LABELS[id.toLowerCase()]??id;}
export function missingRecipeSlots(template:MachineTemplate,values:Record<string,MachineValue>):MachineSlot[]{
  return template.slots.filter(s=>s.role!=='display'&&s.required&&(values[s.id]===undefined||values[s.id]===null||values[s.id]===''||(Array.isArray(values[s.id])&&!(values[s.id] as MachineValue[]).length)));
}
export function filterTemplates(templates:MachineTemplate[],query:string,mod:string,status:string,kind:string,identity?:(t:MachineTemplate)=>{title:string;mode?:string;raw:string|null}):MachineTemplate[]{
  const words=normalizeSearch(query).split(/\s+/).filter(Boolean);
  return templates.filter(t=>(!mod||mod===t.modId)&&(status==='all'||status===t.status)&&(!kind||kind===t.adapter.kind)
    && words.every(q=>`${identity?.(t).title??''} ${identity?.(t).mode??''} ${identity?.(t).raw??''} ${t.name} ${t.modId} ${modTitle(t.modId)} ${t.description} ${t.adapter.operationId??''}`.toLocaleLowerCase().includes(q)))
    .sort((a,b)=>a.modId.localeCompare(b.modId)||a.name.localeCompare(b.name,'ru'));
}
export function matchingRecipes(recipes:MachineRecipe[],template:MachineTemplate,query:string,includeArchived:boolean):MachineRecipe[]{
  const words=normalizeSearch(query).split(/\s+/).filter(Boolean);
  return recipes.filter(r=>r.templateId===template.id&&(includeArchived||r.status==='active')&&words.every(q=>`${r.name} ${JSON.stringify(r.values)}`.toLocaleLowerCase().includes(q)));
}
export function nextSlot(slots:MachineSlot[],layout:MachineTemplate['layout']):MachineSlot{
  let i=slots.length+1;
  while(slots.some(s=>s.id==='slot'+i))i++;
  return {id:'slot'+i,label:'Новый слот',type:'item',role:'input',x:Math.min(layout.width-36,20+(slots.length%6)*48),y:Math.min(layout.height-36,20+Math.floor(slots.length/6)*48),required:true};
}
export function valueLabel(value:MachineValue|undefined,name?:(raw:string)=>string|null):string{
  if(value===undefined||value===null||value==='')return '—';
  if(Array.isArray(value))return value.map(v=>valueLabel(v,name)).join(', ');
  if(isStack(value))return (value.type==='fluid'?value.code:name?.(itemRaw(value))||value.code)+(value.count!==1?` ×${value.count}`:'')+(value.type==='fluid'?' мБ':'');
  if(typeof value==='object')return value.code+' ×'+value.count;
  return String(value);
}
export function writeDownload(filename:string,text:string,type='text/plain'){
  const url=URL.createObjectURL(new Blob([text],{type})); const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export async function copyText(text:string){
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return;}
  const t=document.createElement('textarea');t.value=text;document.body.append(t);t.select();
  try{if(!document.execCommand('copy'))throw Error('Копирование недоступно.')}finally{t.remove();}
}

export const REPLACE_SUPPORTED = new Set(['thermal.smelter','thermal.insolator','thermal.furnace','thermal.pulverizer','thermal.sawmill','thermal.crucible','thermal.transposer_fill','thermal.transposer_extract']);

export function previewFilename(preview:MachinePreview,modId:string):string{
  const format=preview.format==='xml'?'xml':'zs';
  const proposed=preview.filename;
  if(proposed&&/^[A-Za-z0-9_.-]+$/.test(proposed)&&proposed.endsWith('.'+format)&&!proposed.startsWith('.'))return proposed;
  return modId.replace(/[^\w.-]/g,'_')+'_machine.'+format;
}
