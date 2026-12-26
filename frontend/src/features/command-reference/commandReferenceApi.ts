import { apiPath, request } from '../../services/api/client';
import type { CommandCatalog, CommandEntry } from './commandReferenceModel';
export const loadCommandCatalog=()=>request<CommandCatalog>(apiPath('/command-reference'));
export const changeCommandCatalog=(revision:number, action:'upsert'|'archive'|'merge', value:CommandEntry|CommandEntry[]|string)=>
  request<CommandCatalog>(apiPath('/command-reference'),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,action,value})});
