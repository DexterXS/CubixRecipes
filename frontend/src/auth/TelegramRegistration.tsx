import {useEffect,useState} from 'react';
import type {AuthUser} from '../types';
import {can} from './permissions';
import {projectServerUser} from './serverAccess';
import {IdentityGate} from './IdentityGate';
import {StaffTelegramLink} from '../features/staff/StaffTelegramLink';
import {officialStaffBotUrl} from './telegramRegistrationRoute';
import '../features/staff/staff.css';
import './telegram-registration.css';

type ServerId='hitech'|'hitech-mobile';
function isServer(v:unknown):v is ServerId{return v==='hitech'||v==='hitech-mobile';}
function savedServer():ServerId{try{const s=window.localStorage.getItem('active_server_id');return isServer(s)?s:'hitech';}catch{return 'hitech';}}
function label(server:ServerId){return server==='hitech'?'HiTech':'HiTech Mobile';}
export function TelegramReturn({username}:{username?:string|null}={}){
 const url=officialStaffBotUrl(username);
 return url?<a className="telegram-registration-return" href={url} rel="noopener noreferrer" target="_blank">Вернуться в Telegram-бот</a>:<p className="telegram-registration-tip">Вернитесь в личный чат рабочего Telegram-бота. Снова откройте регистрацию после подтверждения.</p>;
}
export function TelegramRegistrationIntro(){return <div className="telegram-registration-intro"><h2>Подключение Telegram</h2><ol><li>Войти через Google</li><li>Указать игровой ник и сервер</li><li>Дождаться проверки владельцем</li><li>Подключить Telegram одноразовым кодом</li></ol><p>Регистрация не выдаёт права автоматически.</p></div>;}
export function TelegramEnrollment({user,refresh,logout,exit,accessAllowed,botUsername}:{user:AuthUser;botUsername?:string|null;refresh:()=>Promise<void>;logout:()=>Promise<void>;exit:()=>void;accessAllowed:boolean}){
 const verified=user.identity?.status==='verified';
 const preferred=isServer(user.identity?.server)?user.identity.server:savedServer();
 const identityKey=JSON.stringify([user.identity?.status,user.identity?.server,user.identity?.nickname]);
 const [selection,setSelection]=useState<{key:string;server:ServerId}>({key:identityKey,server:preferred}),[claim,setClaim]=useState(false),[busy,setBusy]=useState(false);
 const server=selection.key===identityKey?selection.server:preferred;
 const setServer=(next:ServerId)=>setSelection({key:identityKey,server:next});
 const scoped=projectServerUser(user,server),canLink=accessAllowed&&!!scoped&&can(scoped,'tab:staff');
 const pending=user.identity?.status==='pending'||user.identity?.status==='rejected';
 useEffect(()=>{if(verified)setClaim(false);},[verified]);
 if(!user.is_root_admin&&(pending||(claim&&!verified)))return <IdentityGate user={user} refresh={refresh} logout={logout} telegramRegistration returnControl={<TelegramReturn username={botUsername}/>} onExitRegistration={exit} accessAllowed={accessAllowed}/>;
 async function recheck(){setBusy(true);try{await refresh();}finally{setBusy(false);}}
 return <main className="auth-shell"><section className="auth-panel telegram-registration-panel">
   <strong>CubixRecipes · Telegram</strong><h2>{verified||user.is_root_admin?'Подключение Telegram':'Регистрация сотрудника'}</h2>
   <div className="telegram-registration-step"><b>✓ Google-аккаунт подтверждён</b><small>{user.email}</small></div>
   {!accessAllowed?<div className="telegram-registration-tip">Доступ к рабочим разделам пока не подтверждён. Владелец сайта должен разрешить вход.</div>:verified?<div className="telegram-registration-step"><b>✓ Игровой ник подтверждён</b><small>{user.identity?.nickname} · {isServer(user.identity?.server)?label(user.identity.server):'Сервер проверяет владелец'}</small></div>:user.is_root_admin?<p>Владелец сайта может подключить свой аккаунт напрямую.</p>:<div className="telegram-registration-tip">Если у вас уже есть доступ сотрудника, используйте его. Новый ник проверяется владельцем вручную.</div>}
   {!verified&&!user.is_root_admin&&<button type="button" className="ghost-button" onClick={()=>setClaim(true)}>Подтвердить игровой ник</button>}
   {accessAllowed&&(verified||user.is_root_admin||canLink)&&<label className="telegram-registration-field">Сервер сотрудника<select value={server} onChange={e=>{if(isServer(e.target.value))setServer(e.target.value);}}><option value="hitech">HiTech</option><option value="hitech-mobile">HiTech Mobile</option></select></label>}
   {canLink?<div className="staff-page telegram-registration-link"><StaffTelegramLink key={`${user.id}:${server}`} registrationServer={server} registrationBotUsername={botUsername}/></div>:<p className="telegram-registration-tip">Для подключения бота нужны действующий профиль сотрудника и доступ к разделу «Персонал». Если заявка одобрена, попросите владельца проверить эти права.</p>}
   <button type="button" className="ghost-button" disabled={busy} onClick={()=>void recheck()}>Проверить статус доступа</button>
   <TelegramReturn username={botUsername}/>
   <button type="button" className="ghost-button" onClick={exit}>Перейти на сайт без подключения</button>
   <button type="button" className="ghost-button" onClick={()=>void logout()}>Сменить Google-аккаунт</button>
 </section></main>;
}
