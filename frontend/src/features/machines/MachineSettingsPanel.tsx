import type {ReactNode} from 'react';
import {MachineIdentityIcon,type MachineIdentity} from './MachineIdentityBadge';
import type {MachineTemplate,MachineTemplateDraft} from './model';
type Props={form:MachineTemplateDraft;verified:boolean;identity:MachineIdentity;adapters:MachineTemplate[];renderMachineIdentityIcon:(raw:string)=>ReactNode;patch:(p:Partial<MachineTemplateDraft>)=>void;applyAdapter:(id:string)=>void;setPickingIdentity:(v:boolean)=>void;onAutomatic:()=>void};
export function MachineSettingsPanel({form,verified,identity,adapters,renderMachineIdentityIcon,patch,applyAdapter,setPickingIdentity,onAutomatic}:Props){
return <>
    <div className="mach-fields two">
      <label className="mach-field span-all"><span>Механизм из библиотеки</span><select value={verified?form.adapter.operationId??'':form.adapter.kind} onChange={e=>{
        if(e.target.value==='custom'){if(verified&&!window.confirm('Отвязать документированный адаптер? Экспорт станет недоступен.'))return; patch({adapter:{kind:'custom',template:''}})}else if(e.target.value!=='legacy')applyAdapter(e.target.value);
      }}>
        <option value="custom">Создать свой</option>
        {form.adapter.kind==='legacy'&&<option value="legacy">Импортированный шаблон</option>}
        {adapters.map(a=><option key={a.adapter.operationId} value={a.adapter.operationId??''}>{a.modId} — {a.name}</option>)}
      </select></label>
      <label className="mach-field"><span>Название механизма</span><input aria-label="Название механизма" value={form.name} onChange={e=>patch({name:e.target.value})} required maxLength={150}/><small>Показывается как название операции рядом с предметом NEI.</small></label>
      <label className="mach-field"><span>ID мода</span><input value={form.modId} onChange={e=>patch({modId:e.target.value})} required disabled={verified}/></label>
    </div>
    <section className="mach-bind-machine">
      <h3>Предмет механизма</h3>
      <div className="mach-machine-identity"><MachineIdentityIcon identity={identity} renderIcon={renderMachineIdentityIcon}/><div>
        <strong>{identity.raw?identity.title:'Предмет не привязан'}</strong>
        <small>{identity.raw?(form.machineItem?'Выбран вручную':'Определён автоматически')+' · '+identity.raw:'Выберите сам блок механизма в NEI.'}</small>
      </div></div>
      <div className="mach-actions">
        <button type="button" onClick={()=>setPickingIdentity(true)}>{identity.raw?'Изменить предмет':'Выбрать предмет NEI'}</button>
        {form.machineItem!==undefined&&<button type="button" onClick={onAutomatic}>Определить автоматически</button>}
        {form.machineItem!==null&&(identity.raw||form.machineItem)&&<button type="button" onClick={()=>patch({machineItem:null})}>Отвязать предмет</button>}
      </div>
    </section>
    <details className="mach-source"><summary>Дополнительно</summary>
      <label className="mach-field"><span>Описание</span><textarea rows={2} value={form.description} onChange={e=>patch({description:e.target.value})}/></label>
      {form.adapter.kind==='custom'&&<label className="mach-field"><span>Черновик сигнатуры ZenScript (необязательно)</span><textarea rows={3} value={form.adapter.template} onChange={e=>patch({adapter:{kind:'custom',template:e.target.value}})} placeholder="mods.myMod.Machine.addRecipe({output}, {input});"/><small>Один вызов с ID полей в фигурных скобках. Только для просмотра текста.</small></label>}
      {form.adapter.kind!=='custom'&&form.adapter.template&&<details className="mach-source"><summary>Исходный шаблон</summary><pre>{form.adapter.template}</pre></details>}
    </details>
</>;
}
