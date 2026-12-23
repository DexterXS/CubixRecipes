import { appEntryPath } from '../../config/runtime';

// A link names a draft and its server only. It never authenticates the visitor.
export type BestiaryRoute =
  | { kind: 'valid'; server: string; draftId: string | null; edit: boolean }
  | { kind: 'invalid' };
const serverPattern=/^[A-Za-z0-9_-]{1,96}$/;
const idPattern=/^[a-f0-9]{32}$/;
const pendingKey='cubixrecipes:bestiary-route-after-auth:v1';
export function readBestiaryRoute(search:string):BestiaryRoute|null {
 const p=new URLSearchParams(search);
 if(p.get('workspace')!=='bestiary')return null;
 const server=p.get('server')??'',draft=p.get('draft'),mode=p.get('mode');
 if(['workspace','server','draft','mode'].some(key=>p.getAll(key).length>1)||!serverPattern.test(server)||(draft!==null&&!idPattern.test(draft))||(mode!==null&&(!draft||mode!=='edit')))return {kind:'invalid'};
 return {kind:'valid',server,draftId:draft,edit:mode==='edit'};
}
export function bestiaryPath(server:string,draftId?:string|null,edit=false):string {
 if(!serverPattern.test(server)||(draftId!=null&&!idPattern.test(draftId))||(edit&&!draftId))throw Error('Invalid Bestiary target');
 const p=new URLSearchParams({workspace:'bestiary',server});
 if(draftId)p.set('draft',draftId);
 if(edit)p.set('mode','edit');
 return appEntryPath()+'?'+p.toString();
}
export function removeBestiaryRoute():void {
 const u=new URL(window.location.href);
 if(u.searchParams.get('workspace')!=='bestiary')return;
 for(const p of ['workspace','server','draft','mode'])u.searchParams.delete(p);
 window.history.replaceState(window.history.state,'',u.toString());
}
export function rememberBestiaryRouteForLogin():void{
 try{const r=readBestiaryRoute(window.location.search);
 if(r?.kind==='valid')window.sessionStorage.setItem(pendingKey,bestiaryPath(r.server,r.draftId,r.edit));
 else window.sessionStorage.removeItem(pendingKey);
 }catch{/* Storage is optional; the link itself never contains credentials. */}
}
export function restoreBestiaryRouteAfterLogin():void {
 try {
 const path=window.sessionStorage.getItem(pendingKey);window.sessionStorage.removeItem(pendingKey);
 const base=appEntryPath();
 if(!path||window.location.search||!path.startsWith(base+'?'))return;
 const r=readBestiaryRoute(path.slice(base.length));if(r?.kind!=='valid')return;
 // Regenerate the route instead of allowing an arbitrary session-storage URL.
 window.history.replaceState(window.history.state,'',bestiaryPath(r.server,r.draftId,r.edit));
 } catch {/* Leave the current URL intact. */}
}
