import {useState} from 'react';
import type {AuthUser} from '../types';
import {apiPath,request} from '../services/api/client';
import './rank-policy.css';
export function IdentityGate({user,refresh,logout}:{user:AuthUser;refresh:()=>Promise<void>;logout:()=>Promise<void>}){
  const [nickname,setNickname]=useState(user.identity?.nickname||''),[server,setServer]=useState(user.identity?.server||'hitech'),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  async function submit(){setBusy(true);try{await request(apiPath('/auth/identity'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname,server})});await refresh();setStatus('Заявка отправлена. Дождитесь подтверждения владельцем.');}catch(e){setStatus(String(e));}finally{setBusy(false);}}
  return <main className="auth-shell"><section className="auth-panel rank-identity"><strong>CubixRecipes · Регистрация</strong>
    <p>{user.identity?.status==='rejected'?'Заявка отклонена. Проверьте ник и отправьте заново.':user.identity?.nickname?'Ник ожидает подтверждения владельцем.':'Свяжите аккаунт с вашим игровым ником.'}</p>
    <small>{user.email}</small><label>Игровой ник<input value={nickname} maxLength={32} onChange={e=>setNickname(e.target.value)} placeholder="Minecraft nickname"/></label>
    <label>Сервер<select value={server} onChange={e=>setServer(e.target.value)}><option value="hitech">HiTech</option><option value="hitech-mobile">HiTech Mobile</option></select></label>
    <button disabled={busy||!nickname.trim()} onClick={()=>void submit()}>Отправить на подтверждение</button><button disabled={busy} onClick={()=>void refresh()}>Проверить статус</button><button onClick={()=>void logout()}>Выйти</button><div role="status">{status}</div>
  </section></main>;
}
