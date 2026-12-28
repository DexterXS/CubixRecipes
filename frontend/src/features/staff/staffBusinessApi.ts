import {apiPath,AUTH_RECHECK_EVENT,buildRequestHeaders} from '../../services/api/client';

export type CrystalWinner={rank:number;member_id:string;nick:string;server:string;minutes:number;prize:number;};
export type WeeklyCrystalRules={days:number;minimum_minutes:number;prizes:number[];excluded_roles:string[];global_rank:boolean;dedupe_nick:boolean;shortfall_rank:string;};
export type WeeklyCrystalTop={first:string;end:string;winners:CrystalWinner[];status:'complete'|'no_winners';saved:boolean;computed_at:number;minimum_minutes:number;prizes:number[];issuance:'manual_list_only';scoped:boolean;rules:WeeklyCrystalRules;};
export type BusinessAdminSummary={salary_pending:number;discipline_pending:number;problem_pending:number;attendance_pending:number;automation_enabled:boolean;last_run?:{status:string;jobs:number;deferred:number;notifications_enqueued:number;at:number}|null;automation_start?:string|null;};
export class BusinessError extends Error{constructor(public readonly code:number,message:string){super(message);}}
const messages:Record<number,string>={401:'Войдите на сайт снова.',403:'Нет доступа к этой статистике.',404:'Эта статистика пока недоступна на сайте.',409:'Данные изменились. Обновите результаты и повторите проверку.',422:'Расчёт недоступен: проверьте дату или повторите позже, когда данные онлайна будут полными.',429:'Подождите немного и повторите.',503:'Сервис расчётов пока недоступен.'};
/** Do not send personnel data through the application's diagnostic logger. */
async function post<T>(action:string,body:unknown,signal:AbortSignal):Promise<T>{
  const res=await fetch(apiPath('/personnel/telegram/business/'+action),{method:'POST',credentials:'include',cache:'no-store',headers:buildRequestHeaders({'Content-Type':'application/json'}),body:JSON.stringify(body),signal});
  if(!res.ok){if(res.status===401)window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));throw new BusinessError(res.status,messages[res.status]||'Не удалось получить данные расчёта.');}
  return res.json() as Promise<T>;
}
export function weeklyCrystalTop(end:string|undefined,signal:AbortSignal){return post<WeeklyCrystalTop>('history',{section:'weekly_top',...(end?{end}:{} )},signal);}
export function businessError(error:unknown){return error instanceof BusinessError?error.message:'Не удалось связаться с сайтом. Повторите запрос.';}

export function businessAdminSummary(signal:AbortSignal){return post<BusinessAdminSummary>('history',{section:'admin_summary'},signal);}

export type BusinessQueue='salary_tasks'|'discipline_tasks'|'attendance_issues';
export type BusinessTask={id:string;member_id:string;nick:string;server:string;kind?:string;status:string;version:number;week_start:string;week_end:string;online_ms?:number|null;suggested_dc?:number|null;amount_dc?:number|null;edit_reason?:string;can_accept?:boolean;days?:{day:string;ms:number}[];can_close?:boolean;message?:string;};
export type BusinessTaskList={rows:BusinessTask[];total:number;next_offset?:number|null;revision?:number;};
export type BusinessOperation='salary_edit'|'salary_approve'|'discipline_accept'|'discipline_decline'|'attendance_close';
export type BusinessTaskChange={op:BusinessOperation;task_id:string;version:number;amount_dc?:number;reason?:string};
export type BusinessTaskResult={task?:BusinessTask;status?:string;revision:number;duplicate:boolean;};
export function businessTasks(section:BusinessQueue,signal:AbortSignal,options:{offset?:number;task_id?:string}={}){return post<BusinessTaskList>('history',{section,...(section==='attendance_issues'?{}:{status:'pending',limit:20,...options})},signal);}
export function manageBusinessTask(payload:BusinessTaskChange,signal:AbortSignal){return post<BusinessTaskResult>('manage',payload,signal);}
