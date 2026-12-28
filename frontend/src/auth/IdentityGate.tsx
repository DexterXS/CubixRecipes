import {useState,type ReactNode} from 'react';
import type {AuthUser} from '../types';
import {apiPath,request} from '../services/api/client';
import './rank-policy.css';
export function IdentityGate({user,refresh,logout,telegramRegistration=false,returnControl,onExitRegistration,accessAllowed=true}:{user:AuthUser;refresh:()=>Promise<void>;logout:()=>Promise<void>;telegramRegistration?:boolean;returnControl?:ReactNode;onExitRegistration?:()=>void;accessAllowed?:boolean}){
  const [nickname,setNickname]=useState(user.identity?.nickname||''),[server,setServer]=useState(user.identity?.server||'hitech'),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const [editing,setEditing]=useState(!telegramRegistration||user.identity?.status!=='pending'||!user.identity?.nickname);
  const valid=/^[A-Za-z0-9_]{2,32}$/.test(nickname.trim());
  async function submit(){setBusy(true);try{await request(apiPath('/auth/identity'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:nickname.trim(),server})});await refresh();if(telegramRegistration)setEditing(false);setStatus('Заявка отправлена. Дождитесь подтверждения владельцем.');}catch(e){setStatus(String(e));}finally{setBusy(false);}}
  return <main className="auth-shell"><section className="auth-panel rank-identity"><strong>CubixRecipes · Регистрация{telegramRegistration?' Telegram':''}</strong>
    {telegramRegistration&&<><h2>{!editing?'Ожидает подтверждения':'Укажите игровой ник'}</h2><p>✓ Вход через Google выполнен. Ник и сервер проверит владелец сайта, только после этого можно будет подключить бота.</p>{!accessAllowed&&<p className="telegram-registration-tip">Доступ к рабочим разделам не подтверждён. Владелец проверит заявку и доступ.</p>}</>}
    <p>{user.identity?.status==='rejected'?'Заявка отклонена. Проверьте ник и отправьте заново.':user.identity?.nickname?'Ник ожидает подтверждения владельцем.':'Свяжите аккаунт с вашим игровым ником.'}</p>
    <small>{user.email}</small>{editing?<><label>Игровой ник<input value={nickname} maxLength={32} onChange={e=>setNickname(e.target.value)} placeholder="Minecraft nickname"/></label>
    <label>Сервер<select value={server} onChange={e=>setServer(e.target.value)}><option value="hitech">HiTech</option><option value="hitech-mobile">HiTech Mobile</option></select></label>
    <button disabled={busy||!valid} onClick={()=>void submit()}>Отправить на подтверждение</button></>:<><div className="telegram-registration-step"><b>{user.identity?.nickname||nickname}</b><small>{(user.identity?.server||server)==='hitech-mobile'?'HiTech Mobile':'HiTech'} · ожидает проверки</small></div><button type="button" className="ghost-button" onClick={()=>setEditing(true)}>Исправить ник или сервер</button></>}<button disabled={busy} onClick={()=>void refresh()}>Проверить статус</button>{telegramRegistration&&returnControl}{telegramRegistration&&onExitRegistration&&<button type="button" className="ghost-button" onClick={onExitRegistration}>Открыть обычный вход</button>}<button onClick={()=>void logout()}>Выйти</button><div role="status">{status}</div>
  </section></main>;
}
