import { useState } from 'react';
import type { RecipeTaskChecklistGroup } from '../../types';

const EMOJI = ['📌','✅','✨','🔥','🧪','🧱','📦','🛠️','🎯','💡','⚡','⚙️','🔧','🔨','🧰','🗂️','📋','📅','🔍','🔬','🧠','💻','📱','🚀','💎','🪙','🧊','🌿','🌱','🌍','🗺️','🏆','🎁','🎨','🏗️','🏭','🛒','🔋','🔌','⛏️','🪓','🛡️','🧲','📊','🔔','🚧','⚠️','🐛','🧹','📝','📚','🤝','💬','⭐','🌙','❄️','☀️','❤️','💚','🦄','🐉','🧙','🦊','🐱','👑','🎮','🔒','🧩','⏳','🔄','🧭','🥳'];
function localId(prefix: string): string {
  return `${prefix}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}
export function TaskEmojiPicker({label, value, onChange}: {label: string; value: string; onChange: (value: string) => void}) {
  const [open, setOpen] = useState(false);
  return <div className="task-emoji-row">
    <button type="button" className="task-emoji-current" aria-label={label} aria-expanded={open} onClick={() => setOpen(v => !v)}>{value || '＋'}</button>
    {open && <div className="task-emoji-picker" role="group" aria-label="Выбрать эмодзи">
      <label className="task-emoji-custom"><span>Свой эмодзи</span><input aria-label="Свой эмодзи" value={value} maxLength={32} onChange={e => onChange(e.target.value)} /></label>
      <button type="button" aria-label="Убрать эмодзи" onClick={() => {onChange(''); setOpen(false);}}>×</button>
      {EMOJI.map(emoji => <button key={emoji} type="button" aria-label={`Выбрать ${emoji}`} onClick={() => {onChange(emoji);setOpen(false);}}>{emoji}</button>)}
      <button type="button" className="task-emoji-close" onClick={() => setOpen(false)}>Готово</button>
    </div>}
  </div>;
}
function moved<T>(items: T[], from: number, by: number): T[] { const to = from + by; if (to < 0 || to >= items.length) return items; const next = [...items]; [next[from], next[to]] = [next[to], next[from]]; return next; }
export function TaskChecklistEditor({groups,onChange}:{groups: RecipeTaskChecklistGroup[];onChange:(groups: RecipeTaskChecklistGroup[])=>void}) {
  const update = (index: number, patch: Partial<RecipeTaskChecklistGroup>) => onChange(groups.map((group,i)=>i===index?{...group,...patch}:group));
  return <section className="task-checklists-editor" aria-label="Чек-листы">
    <div className="task-section-heading"><strong>Чек-листы</strong><button type="button" className="ghost-button" disabled={groups.length>=100} onClick={()=>onChange([...groups,{id:localId('group'),title:'Новый список',emoji:'✅',items:[]}])}>Добавить группу</button></div>
    {groups.map((group,index)=><div className="task-checklist-group" key={group.id}>
      <TaskEmojiPicker label={`Эмодзи группы ${index+1}`} value={group.emoji} onChange={emoji=>update(index,{emoji})}/>
      <input aria-label="Название группы" value={group.title} maxLength={255} onChange={e=>update(index,{title:e.target.value})}/>
      <div className="task-group-controls"><small>{group.items.filter(item=>item.checked).length}/{group.items.length}</small><button type="button" aria-label="Переместить группу вверх" disabled={!index} onClick={()=>onChange(moved(groups,index,-1))}>↑</button><button type="button" aria-label="Переместить группу вниз" disabled={index===groups.length-1} onClick={()=>onChange(moved(groups,index,1))}>↓</button><button type="button" aria-label="Удалить группу" onClick={()=>onChange(groups.filter((_,i)=>i!==index))}>×</button></div>
      {group.items.map((item,itemIndex)=><div className="task-checklist-item" key={item.id}>
        <input type="checkbox" aria-label={`Выполнено: ${item.text || 'новый пункт'}`} checked={item.checked} onChange={e=>update(index,{items:group.items.map((line,i)=>i===itemIndex?{...line,checked:e.target.checked}:line)})}/>
        <input aria-label="Текст пункта" required value={item.text} maxLength={8192} onChange={e=>update(index,{items:group.items.map((line,i)=>i===itemIndex?{...line,text:e.target.value}:line)})}/>
        <div className="task-group-controls"><button type="button" aria-label="Переместить пункт вверх" disabled={!itemIndex} onClick={()=>update(index,{items:moved(group.items,itemIndex,-1)})}>↑</button><button type="button" aria-label="Переместить пункт вниз" disabled={itemIndex===group.items.length-1} onClick={()=>update(index,{items:moved(group.items,itemIndex,1)})}>↓</button><button type="button" aria-label="Удалить пункт" onClick={()=>update(index,{items:group.items.filter((_,i)=>i!==itemIndex)})}>×</button></div>
      </div>)}
      <button type="button" className="ghost-button" disabled={group.items.length>=200} onClick={()=>update(index,{items:[...group.items,{id:localId('item'),text:'',checked:false}]})}>Добавить пункт</button>
    </div>)}
  </section>;
}
