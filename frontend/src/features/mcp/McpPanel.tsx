import { useEffect, useRef, useState } from 'react';
import { apiPath } from '../../config/runtime';
import { bestiaryPath } from '../bestiary/routes';
import './McpPanel.css';

type Key = { id: string; label: string; server: string; created_at: number; expires_at: number };
type IssuedKey = Key & { token: string };

// Intentionally bypass generic API logging: a newly issued credential must
// never appear in debug logs, localStorage, or the UI after the panel closes.
async function keyRequest<T>(serverId: string, suffix = '', init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiPath('/mcp/keys' + suffix), {
    ...init, credentials: 'include', cache: 'no-store',
    headers: {'Content-Type':'application/json','X-Server-Id':serverId}
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'MCP: ошибка запроса');
  return result as T;
}

export function McpPanel({serverId}: {serverId:string}) {
  const [keys,setKeys]=useState<Key[]>([]);
  const [label,setLabel]=useState('Jarvis');
  const [days,setDays]=useState(90);
  const [issued,setIssued]=useState<IssuedKey|null>(null);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [format,setFormat]=useState<'cubix'|'generic'>('cubix');
  const mounted=useRef(true);
  const endpoint=new URL(apiPath('/mcp'),window.location.origin).href;
  const config=issued ? JSON.stringify(format==='cubix'
    ? {$schema:'https://opencode.ai/config.json',mcp:{servers:{CubixRecipes:{type:'remote',protocol:'legacy',url:endpoint,oauth:false,headers:{Authorization:'Bearer '+issued.token}}}}}
    : {mcpServers:{CubixRecipes:{type:'streamable-http',url:endpoint,headers:{Authorization:'Bearer '+issued.token}}}},null,2) : '';
  async function refresh(){
    try{
      const data=await keyRequest<{keys:Key[]}>(serverId);
      if(mounted.current)setKeys(data.keys);
    }catch(error){if(mounted.current)setStatus(error instanceof Error ? error.message : 'Ошибка загрузки');}
  }
  useEffect(()=>{
    mounted.current=true;
    void refresh();
    return ()=>{mounted.current=false;};
  },[serverId]);
  async function create(){
    if(!label.trim()||busy)return;
    setBusy(true);setStatus('');setIssued(null);setCopied(false);
    try{
      const item=await keyRequest<IssuedKey>(serverId,'',{method:'POST',body:JSON.stringify({label:label.trim(),days})});
      if(!mounted.current)return;
      setIssued(item);
      setStatus('Ключ создан. Скопируйте конфигурацию: повторно токен показан не будет.');
      await refresh();
    }catch(error){if(mounted.current)setStatus(error instanceof Error ? error.message : 'Ошибка создания');}
    finally{if(mounted.current)setBusy(false);}
  }
  async function revoke(key:Key){
    if(busy||!window.confirm(`Отозвать ключ «${key.label}»? Этот клиент больше не сможет подключаться.`))return;
    setBusy(true);setStatus('');
    try{
      await keyRequest(serverId,'/'+encodeURIComponent(key.id),{method:'DELETE'});
      if(!mounted.current)return;
      if(issued?.id===key.id)setIssued(null);
      setStatus('Ключ отозван.');
      await refresh();
    }catch(error){if(mounted.current)setStatus(error instanceof Error ? error.message : 'Ошибка отзыва');}
    finally{if(mounted.current)setBusy(false);}
  }
  let bestiaryUrl:string|null=null;try{bestiaryUrl=bestiaryPath(serverId)}catch{/* Invalid server IDs cannot produce a link. */}
  return <section className="mcp-panel" aria-label="MCP для ИИ">
    <header><h2>🤖 MCP для ИИ</h2><p>Смысловой поиск ресурсов, цены, рецепты и серверные снимки. Синхронизация без удаления облачных крафтов. Проверка и сохранение крафтов в черновики. ИИ не может менять действующие рецепты или публиковать скрипты.</p></header>
    <div className="mcp-url"><label>📖 Мастерская бестиария</label><small>ИИ может читать и править ваши личные черновики на этом сервере. Ссылка edit_url открывает нужный файл в редакторе; view_url открывает просмотр книги. Изменения в игру не публикуются.</small>
      <code>list_bestiary_drafts · get_bestiary_draft · create_bestiary_draft · update_bestiary_draft</code>
      {bestiaryUrl&&<a href={bestiaryUrl} target="_blank" rel="noopener noreferrer">Открыть мастерскую ↗</a>}
    </div>
    <div className="mcp-url"><label>Адрес Streamable HTTP</label><code>{endpoint}</code><small>Ключ привязан к вашей учётной записи и выбранному серверу: {serverId}.</small></div>
    <form className="mcp-key-form" onSubmit={e=>{e.preventDefault();void create();}}>
      <label>Название клиента<input value={label} maxLength={100} onChange={e=>setLabel(e.target.value)} required/></label>
      <label>Срок<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={30}>30 дней</option><option value={90}>90 дней</option><option value={365}>365 дней</option></select></label>
      <button className="primary-button" disabled={busy||!label.trim()} type="submit">Создать ключ</button>
    </form>
    {issued&&<div className="mcp-secret"><strong>Одноразовый показ ключа</strong><small>Не отправляйте токен в общий чат. Вставьте конфигурацию в MCP-клиент.</small><label>Формат клиента<select value={format} onChange={e=>{setFormat(e.target.value as 'cubix'|'generic');setCopied(false);}}><option value="cubix">Как Cubix MCP (OpenCode)</option><option value="generic">mcpServers JSON</option></select></label><textarea aria-label="Конфигурация MCP" readOnly value={config} rows={8} spellCheck={false}/><div className="mcp-buttons">
      <button type="button" className="primary-button" onClick={()=>void navigator.clipboard.writeText(config).then(()=>setCopied(true)).catch(()=>setStatus('Скопируйте текст вручную.'))}>{copied?'Скопировано':'Копировать JSON'}</button>
      <button type="button" className="ghost-button" onClick={()=>setIssued(null)}>Скрыть ключ</button>
    </div></div>}
    <div role="status" className="mcp-status">{status}</div>
    <h3>Выданные ключи</h3>
    {!keys.length&&<p>Пока нет ключей.</p>}
    {keys.map(key=><div key={key.id} className="mcp-key-row"><div><strong>{key.label}</strong><small>До {new Date(key.expires_at*1000).toLocaleDateString('ru-RU')}</small></div><button type="button" className="ghost-button" disabled={busy} onClick={()=>void revoke(key)}>Отозвать</button></div>)}
    <p className="mcp-footnote">После создания крафт появится в разделе «Черновики». Выгружайте только выбранные рецепты; цены являются импортированными минимумами.</p>
  </section>;
}
