import {describe,expect,it} from 'vitest';
import {compressorQuantity,displayedRecipeSlots,presentedRecipeValue,displayedRecipeMissingSlots} from './recipePresentation';
import type {MachineTemplate} from './model';
const template:MachineTemplate={id:'avaritia-compressor',revision:1,modId:'Avaritia',name:'Компрессор',description:'',status:'active',layout:{width:360,height:200},adapter:{kind:'legacy',template:'mods.avaritia.Compressor.remove({out});\n mods.avaritia.Compressor.add({out}, {count}, {input});'},slots:[
  {id:'input',label:'Вход',type:'item',role:'input',x:20,y:20,required:true},
  {id:'out',label:'Выход',type:'item',role:'output',x:200,y:20,required:true},
  {id:'count',label:'Кол-во',type:'number',role:'parameter',x:100,y:100,required:true}
]};
describe('compressor quantity presentation',()=>{
  it('recognizes only known exact Avaritia signature and groups actual amount with input',()=>{
    const p=compressorQuantity(template);
    expect(p).toEqual({inputId:'input',outputId:'out',amountId:'count'});
    expect(displayedRecipeSlots(template,'input',p).map(s=>s.id)).toEqual(['input','count']);
    expect(displayedRecipeSlots(template,'parameter',p)).toHaveLength(0);
    const optional={...template,slots:template.slots.map(s=>({...s,required:false}))};
    expect(displayedRecipeMissingSlots(optional,{},p).map(s=>s.id)).toEqual(['input','out','count']);
    expect(optional.slots.every(s=>!s.required)).toBe(true);
    expect(presentedRecipeValue(template.slots[1],{type:'item',code:'Avaritia:Singularity:1',count:1},p)).toContain('×1');
    expect(presentedRecipeValue(template.slots[0],{type:'item',code:'minecraft:grass',count:7},p)).toBe('minecraft:grass');
    expect(presentedRecipeValue(template.slots[2],2000,p)).toMatch(/2.*000 шт\./);
    expect(compressorQuantity({...template,adapter:{kind:'custom',template:'mods.avaritia.Compressor.add({out},{count},{input}, true);'}})).toEqual(p);
  });
  it('does not infer semantics from generic custom slots or invalid/reordered signatures',()=>{
    for(const text of ['mods.other.Compressor.add({out},{count},{input});','mods.avaritia.Compressor.add({out},{input},{count});','mods.avaritia.Compressor.remove({input});mods.avaritia.Compressor.add({out},{count},{input});','mods.avaritia.Compressor.add({out},{count},{input}); foo();']){
      expect(compressorQuantity({...template,adapter:{kind:'custom',template:text}})).toBeNull();
    }
    expect(compressorQuantity({...template,slots:template.slots.map(s=>s.id==='count'?{...s,type:'item'}:s)})).toBeNull();
    expect(compressorQuantity({...template,modId:'Other'})).toBeNull();
    expect(displayedRecipeSlots(template,'parameter',null).map(s=>s.id)).toEqual(['count']);
  })
});
