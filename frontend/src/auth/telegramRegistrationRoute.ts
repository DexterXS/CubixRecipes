import {appEntryPath} from '../config/runtime';

// This is a local UX hint, never a proof of Telegram identity or authorization.
const pendingKey='cubixrecipes:telegram-registration:v1';
const MAX_AGE=24*60*60*1000;
export function readTelegramRegistration(search:string):boolean{
 const p=new URLSearchParams(search);
 if(p.has('workspace')||p.has('telegram')&&p.has('onboarding'))return false;
 return (p.getAll('telegram').length===1&&p.get('telegram')==='register')||(p.getAll('onboarding').length===1&&p.get('onboarding')==='telegram');
}
export function rememberTelegramRegistration(active:boolean):void{
 try{if(active)window.sessionStorage.setItem(pendingKey,String(Date.now()));else window.sessionStorage.removeItem(pendingKey);}catch{/* optional navigation continuity only */}
}
export function restoreTelegramRegistration():boolean{
 if(readTelegramRegistration(window.location.search)){rememberTelegramRegistration(true);return true;}
 try{
  const stored=Number(window.sessionStorage.getItem(pendingKey));
  if(window.location.search||!Number.isFinite(stored)||stored<=0||Date.now()-stored<0||Date.now()-stored>MAX_AGE){rememberTelegramRegistration(false);return false;}
  // Recreate only the fixed local route; never read a URL from storage.
  window.history.replaceState(window.history.state,'',appEntryPath()+'?telegram=register');return true;
 }catch{return false;}
}
export function finishTelegramRegistration(){
 rememberTelegramRegistration(false);
 try{const u=new URL(window.location.href);if(readTelegramRegistration(u.search)){u.searchParams.delete('telegram');u.searchParams.delete('onboarding');window.history.replaceState(window.history.state,'',u.toString());}}catch{/* Leave the original valid page. */}
}
/** Only the live trusted site response can name the official bot. */
export function officialStaffBotUrl(username?:string|null):string|null{
 const handle=(username||'').trim().replace(/^@/,'');
 return /^[A-Za-z0-9_]{5,32}$/.test(handle)?'https://t.me/'+handle:null;
}
