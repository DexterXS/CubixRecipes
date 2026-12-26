import {fireEvent,render,screen,waitFor,within,cleanup} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {MachineWorkspace} from './MachineWorkspace';
import type {MachineCatalog,MachineTemplate,MachineRecipe} from './model';
import * as api from './api';
vi.mock('./api');
const template:MachineTemplate={id:'compressor-1',revision:2,modId:'IC2',name:'Компрессор',description:'Давление',status:'active',
layout:{width:360,height:200},adapter:{kind:'verified',template:'mods.ic2.Compressor.addRecipe({output}, {input});',operationId:'ic2.compressor'},
slots:[
{id:'input',label:'Сырьё',type:'item',role:'input',x:60,y:70,required:true,defaultValue:null,next:null,separator:', ',options:[]},
{id:'output',label:'Продукт',type:'item',role:'output',x:260,y:70,required:true,defaultValue:null,next:null,separator:', ',options:[]}
]};
const legacy:MachineTemplate={...template,id:'legacy-2',name:'Исторический механизм',modId:'EnderIO',adapter:{kind:'legacy',template:'old();'}};
const custom:MachineTemplate={...template,id:'custom-3',name:'Тестовый механизм',modId:'MyMod',adapter:{kind:'custom',template:'mods.myMod.Machine.addRecipe({output},{input});'}};
const recipe:MachineRecipe={id:'recipe-1',revision:1,templateId:template.id,templateRevision:2,name:'Обработка камня',status:'active',values:{
input:{type:'item',code:'minecraft:stone',count:1},output:{type:'item',code:'minecraft:obsidian',count:1}}};
const data:MachineCatalog={schemaVersion:1,revision:10,updatedAt:null,templates:[template,legacy,custom],recipes:[recipe]};
const itemCatalog=[{raw:'<minecraft:obsidian>',title:'Обсидиан',searchText:'obsidian обсидиан minecraft:obsidian'},
{raw:'<Example:Exact:3>.withTag({foo:1})',title:'Точный вариант',searchText:'точный example:exact'}];
const icon=()=>null;
function open(canEdit=true){return render(<MachineWorkspace serverId="hitech" canEdit={canEdit} catalog={itemCatalog} renderIcon={icon}/>)}
beforeEach(()=>{localStorage.clear();localStorage.setItem('active_server_id','hitech');vi.mocked(api.loadMachines).mockResolvedValue(data);vi.mocked(api.loadMachineAdapters).mockResolvedValue({templates:[{...template,id:'ic2.compressor',revision:1}]});vi.mocked(api.changeMachines).mockResolvedValue({...data,revision:11});vi.mocked(api.previewMachine).mockResolvedValue({code:'mods.ic2.Compressor.addRecipe(<minecraft:obsidian>, <minecraft:stone>);',verified:true,draftOnly:false})});
afterEach(()=>{cleanup();vi.clearAllMocks();vi.restoreAllMocks()});
describe('MachineWorkspace',()=>{
  it('normal mode hides legacy and technical controls, while read-only can inspect archives',async()=>{
    open(false);await screen.findByRole('heading',{name:'Механизмы'});
    await screen.findByRole('button',{name:/Компрессор/});
    expect(screen.queryByRole('button',{name:/Исторический механизм/})).toBeNull();
    expect(screen.queryByRole('button',{name:'+ Механизм'})).toBeNull();
    expect(screen.queryByText('Технические настройки поля')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Архив и схемы'}));
    await screen.findByRole('button',{name:/Исторический механизм/});
    fireEvent.change(screen.getByLabelText('Мод'),{target:{value:'EnderIO'}});
    expect(screen.queryByRole('button',{name:/Компрессор/})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/Исторический механизм/}));
    expect(screen.getByRole('heading',{name:'Исторический механизм'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Редактировать'})).toBeNull();
    expect(api.loadMachineAdapters).not.toHaveBeenCalled();
  });
  it('offers standard mechanisms only for empty server and imports canonical registry',async()=>{
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[],recipes:[]});
    open();fireEvent.click(await screen.findByRole('button',{name:'Добавить стандартные механизмы'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'importCatalog',{templates:[{...template,id:'ic2.compressor',revision:1}],recipes:[]}));
  });
  it('has a direct simple recipe entry and labels incomplete work as draft',async()=>{
    open();await screen.findByRole('button',{name:'+ Рецепт'});
    fireEvent.click(screen.getByRole('button',{name:'+ Рецепт'}));
    expect(screen.getByRole('heading',{name:'Что положить'})).toBeTruthy();
    expect(screen.getByRole('heading',{name:'Что получить'})).toBeTruthy();
    expect(screen.getByText('Дополнительно').closest('details')?.open).toBe(false);
    expect(screen.getByRole('button',{name:'Сохранить черновик'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить черновик'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createRecipe',expect.objectContaining({name:'Рецепт Компрессор',values:{}})));
  });
  it('creates a custom template with typed input and position',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));await screen.findByRole('button',{name:'+ Механизм'});
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    fireEvent.change(screen.getByLabelText('Название механизма'),{target:{value:'Новая машина'}});
    fireEvent.change(screen.getByLabelText('ID мода'),{target:{value:'Example'}});
    fireEvent.click(screen.getByRole('button',{name:'+ Вход'}));
    fireEvent.change(screen.getByLabelText('Название слота'),{target:{value:'Вход жидкости'}});
    fireEvent.change(screen.getByLabelText('Тип'),{target:{value:'fluid'}});
    fireEvent.click(screen.getByText('Технические настройки поля'));fireEvent.click(screen.getByRole('button',{name:'Вправо'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({name:'Новая машина',slots:[expect.objectContaining({type:'fluid',label:'Вход жидкости',x:50})]})));
  });
  it('selects canonical adapter and protects semantic slot fields',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));await screen.findByRole('button',{name:'+ Механизм'});
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    fireEvent.change(screen.getByLabelText('Механизм из библиотеки'),{target:{value:'ic2.compressor'}});
    expect((screen.getByLabelText('Тип') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText('ID мода') as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole('button',{name:'+ Вход'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({adapter:template.adapter})));
  });
  it('creates recipe with exact registry case, metadata and NBT through picker',async()=>{
    open();await screen.findByRole('button',{name:'+ Рецепт'});
    fireEvent.click(screen.getByRole('button',{name:'+ Рецепт'}));
    fireEvent.change(screen.getByLabelText('Название рецепта'),{target:{value:'Мой рецепт'}});
    fireEvent.click(screen.getAllByRole('button',{name:'Выбрать предмет NEI'})[0]);
    const dialog=await screen.findByRole('dialog',{name:'Выбор предмета NEI'});
    fireEvent.change(within(dialog).getByLabelText('Поиск по названию или ID'),{target:{value:'точный'}});
    fireEvent.click(within(dialog).getByRole('button',{name:/Точный вариант/}));
    fireEvent.click(screen.getByRole('button',{name:'Выбрать предмет NEI'}));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:/Обсидиан/}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить рецепт'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createRecipe',expect.objectContaining({values:{input:{type:'item',code:'Example:Exact:3',count:1,nbt:'{foo:1}'},output:{type:'item',code:'minecraft:obsidian',count:1}}})));
  });
  it('generates only verified code via backend and hides export on custom drafts',async()=>{
    open();await screen.findByRole('button',{name:/Обработка камня/});
    fireEvent.click(screen.getByRole('button',{name:/Обработка камня/}));fireEvent.click(screen.getByRole('button',{name:'Получить файл'}));
    await screen.findByLabelText('Готовый ZenScript');
    expect(api.previewMachine).toHaveBeenCalledWith('hitech',template,recipe.values,expect.any(AbortSignal),undefined);
    expect(screen.getByRole('button',{name:'Скачать .zs'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'← Назад'}));fireEvent.click(screen.getByRole('button',{name:/Тестовый механизм/}));fireEvent.click(screen.getByRole('button',{name:'+ Рецепт'}));
    fireEvent.change(screen.getByLabelText('Название рецепта'),{target:{value:'Мой черновик'}});
    for(let i=0;i<2;i++){fireEvent.click(screen.getAllByRole('button',{name:'Выбрать предмет NEI'})[0]);fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button',{name:/Обсидиан/}));}
    vi.mocked(api.previewMachine).mockResolvedValue({code:'draft',verified:false,draftOnly:true});
    fireEvent.click(screen.getByRole('button',{name:'Подготовить черновик'}));
    await screen.findByText('draft');
    expect(screen.queryByRole('button',{name:'Скачать .zs'})).toBeNull();
  });

  it('only exports verified XML using the format chosen by backend and shows warnings',async()=>{
    vi.mocked(api.previewMachine).mockResolvedValue({code:'<recipe/>',verified:true,draftOnly:false,format:'xml',filename:'AlloySmelterRecipes_User.xml',warnings:['Объедините с существующим XML.']});
    open();await screen.findByRole('button',{name:/Обработка камня/});
    fireEvent.click(screen.getByRole('button',{name:/Обработка камня/}));fireEvent.click(screen.getByRole('button',{name:'Получить файл'}));
    await screen.findByLabelText('Готовый XML');
    expect(screen.getByText('Объедините с существующим XML.')).toBeTruthy();
    expect(screen.getByRole('button',{name:'Скачать .xml'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Скачать .zs'})).toBeNull();
  });
  it('requires explicit old recipe confirmation before generating supported replacement',async()=>{
    const te={...template,modId:'ThermalExpansion',adapter:{...template.adapter,operationId:'thermal.smelter'}};
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[te]});
    open();await screen.findByRole('button',{name:/Обработка камня/});
    fireEvent.click(screen.getByRole('button',{name:/Обработка камня/}));fireEvent.click(screen.getByText('Дополнительно'));
    fireEvent.click(screen.getByLabelText(/Замена старого рецепта/));
    fireEvent.click(screen.getByRole('button',{name:'Получить файл'}));
    expect(api.previewMachine).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Я сверил/));
    fireEvent.click(screen.getByRole('button',{name:'Получить файл'}));
    await waitFor(()=>expect(api.previewMachine).toHaveBeenCalledWith('hitech',te,recipe.values,expect.any(AbortSignal),recipe.values));
  });

  it('keeps dense 83-slot layouts selectable without displaying all labels',async()=>{
    const dense={...legacy,layout:{width:720,height:700},slots:Array.from({length:83},(_,i)=>({id:'s'+i,label:'Slot '+i,type:'item' as const,role:'input' as const,x:50+(i%9)*70,y:30+Math.floor(i/9)*65,required:false}))};
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[dense],recipes:[]});
    const {container}=open();
    await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));
    await screen.findByText(/Крупная схема/);
    expect(container.querySelector('.mach-canvas-dense')?.querySelectorAll('button')).toHaveLength(83);
    fireEvent.click(screen.getByRole('button',{name:'Редактировать'}));
    fireEvent.click(screen.getByText('Визуальная схема (необязательно)'));fireEvent.click(screen.getByRole('button',{name:'Слот Slot 82 (s82)'}));fireEvent.click(screen.getByText('Технические настройки поля'));
    expect((screen.getByLabelText('ID слота') as HTMLInputElement).value).toBe('s82');
  });
  it('blocks stale export until deliberate rebind',async()=>{
    vi.mocked(api.loadMachines).mockResolvedValue({...data,recipes:[{...recipe,templateRevision:1}]});
    open();await screen.findByRole('button',{name:/Обработка камня/});
    fireEvent.click(screen.getByRole('button',{name:/Обработка камня/}));
    expect((screen.getByRole('button',{name:'Получить файл'}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button',{name:'Сохранить рецепт'}) as HTMLButtonElement).disabled).toBe(true);
    vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(screen.getByRole('button',{name:'Перенести на v2'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить рецепт'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateRecipe',expect.objectContaining({templateRevision:2})));
  });
});
