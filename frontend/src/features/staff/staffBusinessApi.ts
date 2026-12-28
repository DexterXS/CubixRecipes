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
