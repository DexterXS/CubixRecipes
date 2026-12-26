import {apiPath,request} from '../../services/api/client';
import type {MachineCatalog,MachineTemplate,MachineValue,MachineImport,MachineTemplateDraft,MachineRecipeDraft,MachinePreview} from './model';
function scopeHeaders(serverId:string,json=false):Record<string,string>{
  // Shared client derives X-Server-Id from current storage. Reject requests from
  // a stale, unmounting workspace rather than letting it write to a new server.
  const active=window.localStorage.getItem('active_server_id');
  if(active&&active!==serverId)throw new Error('Сервер изменился. Откройте раздел заново.');
  return {'X-Server-Id':serverId,...(json?{'Content-Type':'application/json'}:{})};
}
export const loadMachines=async(serverId:string,signal?:AbortSignal)=>request<MachineCatalog>(apiPath('/machines'),{headers:scopeHeaders(serverId),signal});
export const loadMachineAdapters=async(serverId:string,signal?:AbortSignal)=>request<{templates:MachineTemplate[]}>(apiPath('/machines/adapters'),{headers:scopeHeaders(serverId),signal});
export type MachineAction='createTemplate'|'updateTemplate'|'archiveTemplate'|'createRecipe'|'updateRecipe'|'archiveRecipe'|'importCatalog'|'importLegacy';
export type MachineMutation=MachineTemplateDraft|MachineRecipeDraft|{id:string;revision:number}|MachineImport|unknown[];
export const changeMachines=async(serverId:string,revision:number,action:MachineAction,value:MachineMutation)=>request<MachineCatalog>(apiPath('/machines'),{method:'PATCH',headers:scopeHeaders(serverId,true),body:JSON.stringify({revision,action,value})});
export const previewMachine=async(serverId:string,template:MachineTemplate,values:Record<string,MachineValue>,signal?:AbortSignal,oldValues?:Record<string,MachineValue>)=>request<MachinePreview>(apiPath('/machines/preview'),{method:'POST',headers:scopeHeaders(serverId,true),body:JSON.stringify({template,values,mode:oldValues?'replace':'add',templateRevision:template.revision,...(oldValues?{oldValues}:{})}),signal});
