import {describe,expect,it} from 'vitest';
import {itemFromRaw,itemRaw,itemSearch,recipeFor,previewFilename,cloneTemplate,type MachineTemplate} from './model';
describe('machine editor data',()=>{
  it('preserves exact case, meta and NBT; rejects arbitrary expressions',()=>{
    const raw='<Example:Item:3>.withTag({foo:1})';
    expect(itemRaw(itemFromRaw(raw)!)).toBe(raw);
    expect(itemFromRaw(raw+'; commands.execute()')).toBeNull();
    expect(itemFromRaw('<x:y> * 0')).toBeNull();
  });
  it('supports exact fulltext catalog search',()=>{
    expect(itemSearch([{title:'Blue wool',raw:'<minecraft:wool:3>',searchText:'wool 3'}],'minecraft:wool:3')).toHaveLength(1);
  });
  it('keeps canonical XML filename and rejects path traversal filenames',()=>{
    expect(previewFilename({code:'<x/>',verified:true,draftOnly:false,format:'xml',filename:'AlloySmelterRecipes_User.xml'},'EnderIO')).toBe('AlloySmelterRecipes_User.xml');
    expect(previewFilename({code:'<x/>',verified:true,draftOnly:false,format:'xml',filename:'../unsafe.xml'},'EnderIO')).toBe('EnderIO_machine.xml');
  });
  it('copies template without identity and copies defaults without aliasing',()=>{
    const t:MachineTemplate={id:'a',revision:2,name:'Example',description:'',modId:'x',status:'active',layout:{width:100,height:100},
      slots:[{id:'one',label:'One',type:'item',role:'input',x:1,y:2,required:true,defaultValue:{type:'item',code:'x:y',count:2}}],
      adapter:{kind:'custom',template:''}};
    expect(cloneTemplate(t)).not.toHaveProperty('id');expect(recipeFor(t).values.one).toEqual(t.slots[0].defaultValue);expect(recipeFor(t).values.one).not.toBe(t.slots[0].defaultValue);
  });
});
