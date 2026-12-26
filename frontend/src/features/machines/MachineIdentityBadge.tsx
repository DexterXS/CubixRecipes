import type {ReactNode} from 'react';
import {createMachineIdentityResolver} from './machineIdentity';
export type MachineIdentity = ReturnType<ReturnType<typeof createMachineIdentityResolver>>;
export function MachineIdentityIcon({identity,renderIcon}:{identity:MachineIdentity;renderIcon:(raw:string)=>ReactNode}){
  const icon=identity.raw?renderIcon(identity.raw):null;
  const available=icon!==null&&icon!==undefined&&icon!==false;
  const tooltip=identity.raw?(available?identity.raw:'Иконка недоступна · '+identity.raw):'Предмет не привязан';
  return <span className={'mach-identity-icon '+(!available?'unbound':'')} aria-hidden="true" title={tooltip}>{available?<span className="mach-icon">{icon}</span>:<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 3 8v8l9 5 9-5V8Z M3 8l9 5 9-5 M12 13v8"/><path d="m8 5 9 5"/></svg>}</span>
}
export function machineSubtitle(identity:MachineIdentity,name:string):string{
  const sameTitle=identity.title.trim().toLocaleLowerCase()===name.trim().toLocaleLowerCase();
  const operation=identity.mode;
  // Avoid repeating a canonical mode already included in the operation label.
  if(operation&&(!sameTitle&&name.toLocaleLowerCase().includes(operation.toLocaleLowerCase())))return name;
  return [...new Set([operation,!sameTitle?name:''].filter(Boolean))].join(' · ');
}
