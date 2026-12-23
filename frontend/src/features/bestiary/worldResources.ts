import rows from './worldResources.json';
import type { BestiaryCall } from './script';

export type Resource = {name:string;raw:string|null;status:string;source:string;note?:string};
export type WorldResources = {dimensionId:number;name:string;provider:string;description:string;resources:Resource[];source:string};
const worlds = new Map<number, WorldResources>(rows.map(row => [row.dimensionId, row]));
// Exact authored literal ID, never a guess from a title/key/provider or a
// mobile dimension. Conflicting, missing or dynamic declarations are unknown.
export function findWorldResources(server:string|undefined, records:BestiaryCall[]):WorldResources|undefined {
  if(server !== 'hitech') return undefined;
  const declarations = records.filter(c=>c.name==='addDimension');
  if(!declarations.length) return undefined;
  const ids = declarations.map(c=>{
    const arg=c.args[3];
    return c.editable && c.args[0]?.kind==='string' && arg?.kind==='number' && /^-?(?:0|[1-9]\d*)$/.test(arg.raw) && Number.isSafeInteger(Number(arg.raw)) ? Number(arg.raw) : null;
  });
  const id=ids[0];
  return id!==null && ids.every(v=>v===id) ? worlds.get(id) : undefined;
}
export function trustedSourceLink(value:string):string|undefined {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : undefined;
  } catch {return undefined;}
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
