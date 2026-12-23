import { useState } from 'react';
import { validateCloudRecipeFilename, type SavePreset, type SavePresets } from './savePresets';
import './RecipeSave.css';

const EMOJI = ['📌','📦','⚙️','💎','🧊','🔧','⚡','🛠️','🌱','🔥','🪄','🚀','🏗️','🔮','🧪','⭐'];

type CloudProps = { filename: string; error: string; saving: boolean; modFilename: string; presets: SavePresets; onChange: (value: string) => void; onClose: () => void; onSubmit: () => void; onManage: () => void };
export function CloudRecipeSaveDialog(p: CloudProps) {
  const validation = validateCloudRecipeFilename(p.filename);
  const defaultPreset = p.presets.presets.find(x => x.id === p.presets.defaultId);
  return <div className="modal-backdrop" role="presentation" onClick={p.saving ? undefined : p.onClose}>
    <form className="modal cloud-save-modal recipe-save-dialog" role="dialog" aria-modal="true" aria-label="Сохранить рецепт в облако" onKeyDown={e=>{if(e.key==='Escape'&&!p.saving){e.stopPropagation();p.onClose()}}} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); if (!p.saving && validation.filename) p.onSubmit(); }}>
      <div className="modal-header"><div><h2>☁️ Сохранить крафт</h2><span className="modal-subtitle">Добавляет рецепт. Содержимое файла сохраняется.</span></div><button type="button" className="ghost-button" title="Закрыть без сохранения" disabled={p.saving} onClick={p.onClose}>×</button></div>
      <div className="settings-modal-body recipe-save-body">
        <div className="recipe-save-quick"><button type="button" className="secondary-button" title={`По моду: ${p.modFilename}`} onClick={() => p.onChange(p.modFilename)} disabled={p.saving}>📦 По моду</button>
          {defaultPreset && <button type="button" className="secondary-button" disabled={p.saving} title={`Шаблон по умолчанию: ${defaultPreset.filename}`} onClick={() => p.onChange(defaultPreset.filename)}>⭐ {defaultPreset.name}</button>}
          {p.presets.presets.length > 0 && <select aria-label="Выбрать закреплённый шаблон" value="" disabled={p.saving} onChange={e => { const preset=p.presets.presets.find(x=>x.id===e.target.value); if(preset) p.onChange(preset.filename); }}><option value="">📌 Шаблоны</option>{p.presets.presets.map(x=><option value={x.id} key={x.id}>{x.emoji} {x.name}</option>)}</select>}
          <button type="button" className="ghost-button" title="Настроить закреплённые шаблоны" aria-label="Настроить шаблоны" disabled={p.saving} onClick={p.onManage}>⚙️</button></div>
        <label className="field-block"><span>Имя .zs файла</span><input aria-label="cloud-save-filename" autoFocus value={p.filename} disabled={p.saving} onChange={e=>p.onChange(e.target.value)} placeholder="minecraft.zs" maxLength={180}/></label>
        <div className="cloud-save-preview"><span>Файл в облаке</span><strong>{validation.filename ?? '...'}</strong></div>
        {(p.error || validation.error) && <div role="alert" className="inline-hint inline-hint-warning">{p.error || validation.error}</div>}
        <div className="inline-actions cloud-save-actions"><button type="button" className="ghost-button" disabled={p.saving} onClick={p.onClose}>Отмена</button><button type="submit" disabled={p.saving || Boolean(validation.error)}>{p.saving ? 'Сохраняем…' : 'Сохранить'}</button></div>
      </div>
    </form>
  </div>;
}

type ManagerProps = { value: SavePresets; loading: boolean; saving: boolean; error: string; initialFilename: string; onSave: (value: SavePresets) => Promise<boolean>; refresh: () => void; onClose: () => void };
export function SavePresetManager(p: ManagerProps) {
  const [name, setName] = useState('');
  const [filename, setFilename] = useState(p.initialFilename);
  const [emoji, setEmoji] = useState('📌');
  const [editId, setEditId] = useState<string | null>(null);
  const [makeDefault, setMakeDefault] = useState(false);
  const validation=validateCloudRecipeFilename(filename);
  const busy=p.loading || p.saving;
  const reset=()=>{setName('');setFilename(p.initialFilename);setEmoji('📌');setEditId(null);setMakeDefault(false)};
  const edit=(preset:SavePreset)=>{setEditId(preset.id);setName(preset.name);setFilename(preset.filename);setEmoji(preset.emoji);setMakeDefault(p.value.defaultId===preset.id)};
  async function submit() {
    if(busy||!name.trim()||!validation.filename||(!editId&&p.value.presets.length>=30))return;
    const id=editId??(globalThis.crypto?.randomUUID?.()??`preset-${Date.now()}-${Math.random().toString(36).slice(2,9)}`);
    const preset={id,name:name.trim(),filename:validation.filename,emoji:emoji.trim()};
    const presets=editId?p.value.presets.map(x=>x.id===id?preset:x):[...p.value.presets,preset];
    if(await p.onSave({...p.value,presets,defaultId:makeDefault?id:p.value.defaultId===id?null:p.value.defaultId}))reset();
  }
  return <div className="modal-backdrop recipe-preset-backdrop" role="presentation" onClick={busy?undefined:p.onClose}>
    <section className="modal cloud-save-modal recipe-save-dialog" role="dialog" aria-modal="true" aria-label="Шаблоны сохранения" onKeyDown={e=>{if(e.key==='Escape'&&!p.saving){e.stopPropagation();p.onClose()}}} onClick={e=>e.stopPropagation()}>
      <div className="modal-header"><div><h2>📌 Шаблоны сохранения</h2><span className="modal-subtitle">Закрепите файлы для быстрых сохранений.</span></div><button type="button" className="ghost-button" title="Закрыть" disabled={p.saving} onClick={p.onClose}>×</button></div>
      <div className="settings-modal-body recipe-save-body">
        {p.loading && <span className="inline-hint">Загрузка…</span>}
        {p.error && <div role="alert" className="inline-hint inline-hint-warning">{p.error} <button type="button" onClick={p.refresh} disabled={busy}>Обновить</button></div>}
        <div className="recipe-preset-list">
          <div className="recipe-preset-row"><div><strong>📦 По названию мода</strong><small>Автоматическое имя файла</small></div><button type="button" className="ghost-button" title="Использовать название мода по умолчанию" aria-label="По моду по умолчанию" disabled={busy || p.value.defaultId===null} onClick={()=>void p.onSave({...p.value,defaultId:null})}>{p.value.defaultId===null?'⭐':'☆'}</button></div>
          {p.value.presets.map(x=><div className="recipe-preset-row" key={x.id}><div><strong>{x.emoji} {x.name}</strong><small>{x.filename}</small></div><button type="button" className="ghost-button" title="Сделать шаблоном по умолчанию" aria-label={`По умолчанию: ${x.name}`} disabled={busy||p.value.defaultId===x.id} onClick={()=>void p.onSave({...p.value,defaultId:x.id})}>{p.value.defaultId===x.id?'⭐':'☆'}</button><button type="button" className="ghost-button" title="Изменить шаблон; файлы не переименовываются" aria-label={`Изменить ${x.name}`} disabled={busy} onClick={()=>edit(x)}>✏️</button><button type="button" className="ghost-button" title="Открепить шаблон. Файл и крафты останутся в облаке." aria-label={`Открепить ${x.name}`} disabled={busy} onClick={()=>{void p.onSave({...p.value,presets:p.value.presets.filter(y=>y.id!==x.id),defaultId:p.value.defaultId===x.id?null:p.value.defaultId}).then(ok=>{if(ok&&editId===x.id)reset()})}}>✕</button></div>)}
        </div>
        <form className="recipe-preset-form" onSubmit={e=>{e.preventDefault();void submit()}}>
          <strong>{editId?'✏️ Редактировать шаблон':'➕ Новый шаблон'}</strong>
          <div className="recipe-preset-name"><input aria-label="Эмодзи шаблона" title="Своя иконка" value={emoji} maxLength={32} onChange={e=>setEmoji(e.target.value)} disabled={busy}/><input aria-label="Название шаблона" autoFocus placeholder="Например: Зимний баланс" maxLength={80} value={name} onChange={e=>setName(e.target.value)} disabled={busy}/></div>
          <div className="recipe-preset-emojis">{EMOJI.map(icon=><button type="button" key={icon} title={`Выбрать ${icon}`} aria-pressed={emoji===icon} disabled={busy} onClick={()=>setEmoji(icon)}>{icon}</button>)}</div>
          <label className="field-block"><span>Имя файла .zs</span><input aria-label="Файл шаблона" value={filename} onChange={e=>setFilename(e.target.value)} maxLength={180} disabled={busy}/></label>
          {validation.error&&<small className="inline-hint-warning">{validation.error}</small>}
          <label className="recipe-preset-default"><input type="checkbox" checked={makeDefault} disabled={busy} onChange={e=>setMakeDefault(e.target.checked)}/> Сделать шаблоном по умолчанию</label>
          <div className="inline-actions">{editId&&<button type="button" className="ghost-button" onClick={reset}>Отмена</button>}<button type="submit" title="Закрепляет путь, не создавая и не удаляя файл" disabled={busy||Boolean(p.error)||!name.trim()||!validation.filename||(!editId&&p.value.presets.length>=30)}>{editId?'Сохранить':'📌 Закрепить'}</button></div>
        </form>
        <small>Открепление не удаляет файлы или рецепты. Шаблоны личные для текущего сервера.</small>
      </div>
    </section>
  </div>;
}
