import { apiPath, request, requestBlob } from '../../services/api/client';
import { buildParams,type NickFilters,type NickPage,type NickConfig,type NickConfigUpdate } from './model';
export const loadNicks=(filters:NickFilters,after='',signal?:AbortSignal)=>request<NickPage>(apiPath('/nicks?'+buildParams(filters,after)),{signal});
export const exportNicks=(filters:NickFilters,signal?:AbortSignal)=>requestBlob(apiPath('/nicks/export.txt?'+buildParams(filters,'',true)),{signal});
export const loadNickConfig=(signal?:AbortSignal)=>request<NickConfig>(apiPath('/nicks/settings'),{signal});
export const updateNickConfig=(config:NickConfigUpdate,signal?:AbortSignal)=>request<NickConfig>(apiPath('/nicks/settings'),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(config),signal});
export function downloadTxt(blob:Blob,filename:string) {
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;
  a.download=filename.toLowerCase().endsWith('.txt')?filename:'nicks.txt';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
