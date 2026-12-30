import { useMemo, useRef, useState } from 'react';
import type { RecipeDraftTemplate } from '../../types';
import { organizeRecipeDraftTemplates } from '../../services/api/items';

export type DraftView = 'active'|'archive';
export type DraftOrganizationOperation = 'move'|'archive'|'restore';
export type DraftFilters = {view:DraftView; folder:string|null; mod:string; author:string; type:string};
export const emptyDraftFilters:DraftFilters = {view:'active',folder:null,mod:'',author:'',type:''};
export const draftFolder = (draft:RecipeDraftTemplate) => typeof draft.folder==='string'?draft.folder:'';
export const draftMod = (draft:RecipeDraftTemplate) => /^<([^:>]+):/.exec(draft.outputRaw)?.[1]??'unknown';
export const recipeTypeLabel=(type:string)=>({hypercube:'HyperCube',avaritia_extreme_shaped:'Avaritia',cubixcraft_shaped:'CubixCraft',ct_shaped:'Обычный крафт',ct_shapeless:'Бесформенный крафт'} as Record<string,string>)[type]??type;
export function filterOrganizedDrafts(templates:readonly RecipeDraftTemplate[],filters:DraftFilters) {
  return templates.filter(d=>Boolean(d.archivedAt)===(filters.view==='archive')&&(filters.folder===null||draftFolder(d)===filters.folder)&&(!filters.mod||draftMod(d)===filters.mod)&&(!filters.author||d.createdByEmail===filters.author)&&(!filters.type||d.recipe.recipe_type===filters.type));
}
function counts(values:string[]) {
  const map=new Map<string,number>();values.forEach(v=>map.set(v,(map.get(v)??0)+1));return Array.from(map,([value,count])=>({value,count})).sort((a,b)=>a.value.localeCompare(b.value,'ru'));
}
export function canOrganizeDraft(draft:RecipeDraftTemplate,email:string,canEditAll:boolean,canCreate:boolean) {
  return canCreate&&!draft.localOnly&&(canEditAll||draft.createdByEmail.trim().toLowerCase()===email.trim().toLowerCase());
}
export function useDraftOrganization(templates:RecipeDraftTemplate[], options:{scope:string;serverId?:string;email:string;canEditAll:boolean;canCreate:boolean;onUpdated:(rows:RecipeDraftTemplate[],scope:string)=>void;onConflict:()=>void}) {
  const [filters,setFilters]=useState<DraftFilters>(emptyDraftFilters);
  const [pending,setPending]=useState(false);const [status,setStatus]=useState('');const lock=useRef(false);const currentScope=useRef(options.scope);currentScope.current=options.scope;
  const viewTemplates=useMemo(()=>templates.filter(d=>Boolean(d.archivedAt)===(filters.view==='archive')),[templates,filters.view]);
  const filtered=useMemo(()=>filterOrganizedDrafts(templates,filters),[templates,filters]);
  const facets=useMemo(()=>({folders:counts(viewTemplates.map(draftFolder)),mods:counts(viewTemplates.map(draftMod)),authors:counts(viewTemplates.map(d=>d.createdByEmail)),types:counts(viewTemplates.map(d=>d.recipe.recipe_type)),allFolders:counts(templates.map(draftFolder)).filter(f=>f.value)}),[viewTemplates,templates]);
  const totals=useMemo(()=>({active:templates.filter(d=>!d.archivedAt).length,archive:templates.filter(d=>Boolean(d.archivedAt)).length}),[templates]);
  const setFilter=<K extends keyof DraftFilters>(key:K,value:DraftFilters[K])=>setFilters(current=>key==='view'?{...emptyDraftFilters,view:value as DraftView}:{...current,[key]:value});
  const reset=()=>setFilters(current=>({...emptyDraftFilters,view:current.view}));
  const resetForNew=()=>setFilters(emptyDraftFilters);
  const canOrganize=(draft:RecipeDraftTemplate)=>canOrganizeDraft(draft,options.email,options.canEditAll,options.canCreate);
  async function organize(rows:readonly RecipeDraftTemplate[],operation:DraftOrganizationOperation,folder?:string) {
    if(lock.current||!rows.length||rows.some(d=>!canOrganize(d)))return false;
    const scope=options.scope;lock.current=true;setPending(true);setStatus('');
    try {
      const response=await organizeRecipeDraftTemplates(rows,operation,folder,options.serverId);
      if(scope!==currentScope.current)return false;
      if(response.templates.length!==rows.length)throw Error('Сервер вернул неполный результат');
      options.onUpdated(response.templates,scope);setStatus(`Обновлено: ${response.templates.length}`);return true;
    } catch(error) {
      if(scope===currentScope.current){setStatus(error instanceof Error?error.message:'Не удалось организовать черновики');options.onConflict();}return false;
    } finally {lock.current=false;if(scope===currentScope.current)setPending(false);}
  }
  return {filters,setFilter,reset,resetForNew,filtered,viewTemplates,facets,totals,pending,status,canOrganize,organize};
}
export type DraftOrganization = ReturnType<typeof useDraftOrganization>;
