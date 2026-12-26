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
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.change(screen.getByLabelText('Название механизма'),{target:{value:'Новая машина'}});
    fireEvent.change(screen.getByLabelText('ID мода'),{target:{value:'Example'}});
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    fireEvent.click(screen.getByRole('button',{name:'+ Элемент'}));
    fireEvent.click(within(screen.getByRole('dialog',{name:'Добавить элемент'})).getByRole('button',{name:'Жидкость'}));
    fireEvent.change(screen.getByLabelText('Название слота'),{target:{value:'Вход жидкости'}});
    fireEvent.change(screen.getByLabelText('Тип'),{target:{value:'fluid'}});
    fireEvent.click(screen.getByText('Технические настройки поля'));fireEvent.click(screen.getByRole('button',{name:'Вправо'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({name:'Новая машина',slots:[expect.objectContaining({type:'fluid',label:'Вход жидкости',x:50})]})));
  });
  it('selects canonical adapter and protects semantic slot fields',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));await screen.findByRole('button',{name:'+ Механизм'});
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.change(screen.getByLabelText('Механизм из библиотеки'),{target:{value:'ic2.compressor'}});
    expect((screen.getByLabelText('ID мода') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Сырьё (input)'}));
    expect((screen.getByLabelText('Тип') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole('button',{name:'+ Элемент'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({adapter:template.adapter})));
  });
  it('opens only contextual constructor controls, places parameter and decoration without overlap, and keeps move mode on canvas',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));await screen.findByRole('button',{name:'+ Механизм'});
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    expect(screen.getByRole('button',{name:'Быстро создать схему'})).toBeTruthy();
    expect(screen.queryByLabelText('Схема механизма')).toBeNull();
    expect(screen.queryByLabelText('Название механизма')).toBeNull();
    expect(screen.queryByLabelText('Название слота')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.change(screen.getByLabelText('Название механизма'),{target:{value:'Графический тест'}});
    fireEvent.change(screen.getByLabelText('ID мода'),{target:{value:'Example'}});
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    fireEvent.click(screen.getByRole('button',{name:'+ Элемент'}));
    let palette=screen.getByRole('dialog',{name:'Добавить элемент'});
    fireEvent.click(within(palette).getByRole('button',{name:'Параметр'}));
    fireEvent.click(within(palette).getByRole('button',{name:'Число'}));
    fireEvent.click(screen.getByRole('button',{name:'Вернуться к схеме'}));
    fireEvent.click(screen.getByRole('button',{name:'+ Элемент'}));
    palette=screen.getByRole('dialog',{name:'Добавить элемент'});
    fireEvent.click(within(palette).getByRole('button',{name:'Оформление'}));
    fireEvent.click(within(palette).getByRole('button',{name:'Группа / заголовок'}));
    fireEvent.click(screen.getByRole('button',{name:'Вернуться к схеме'}));
    fireEvent.click(screen.getByRole('button',{name:/Переместить/}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Параметр 1 (slot1)'}));
    expect(screen.queryByLabelText('Название слота')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/Перемещение/}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({slots:[expect.objectContaining({role:'parameter',y:35}),expect.objectContaining({role:'display',y:85})]})));
  });
  it('quick-start creates five inputs and three outputs in separate columns, nonoverlapping positions and preserves all eight slots on save',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));await screen.findByRole('button',{name:'+ Механизм'});
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.change(screen.getByLabelText('Название механизма'),{target:{value:'5x3 механизм'}});
    fireEvent.change(screen.getByLabelText('ID мода'),{target:{value:'Example'}});
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    fireEvent.click(screen.getByRole('button',{name:'Быстро создать схему'}));
    const wizard=screen.getByRole('dialog',{name:'Быстро создать схему'});
    fireEvent.change(within(wizard).getByLabelText('Количество: Вход'),{target:{value:'5'}});
    fireEvent.change(within(wizard).getByLabelText('Количество: Результат'),{target:{value:'3'}});
    expect(within(wizard).getByText('8 элементов')).toBeTruthy();
    fireEvent.click(within(wizard).getByRole('button',{name:'Создать схему'}));
    expect(within(screen.getByLabelText('Схема механизма')).getAllByRole('button')).toHaveLength(8);
    expect(screen.queryByRole('button',{name:'Быстро создать схему'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'createTemplate',expect.objectContaining({name:'5x3 механизм'})));
    const value=vi.mocked(api.changeMachines).mock.calls.at(-1)?.[3] as MachineTemplate;
    expect(value.slots).toHaveLength(8);
    expect(value.slots.filter(s=>s.role==='input')).toHaveLength(5);
    expect(value.slots.filter(s=>s.role==='output')).toHaveLength(3);
    expect(value.slots.every(s=>s.type==='item')).toBe(true);
    expect(new Set(value.slots.map(s=>s.id)).size).toBe(8);
    expect(new Set(value.slots.map(s=>s.x+':'+s.y)).size).toBe(8);
    expect(Math.max(...value.slots.filter(s=>s.role==='input').map(s=>s.x))).toBeLessThan(Math.min(...value.slots.filter(s=>s.role==='output').map(s=>s.x)));
    expect(value.layout.height).toBeGreaterThan(Math.max(...value.slots.map(s=>s.y)));
  });
  it('connects custom slots visually and rejects reverse cycles without changing existing links',async()=>{
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));
    fireEvent.click(await screen.findByRole('button',{name:/Тестовый механизм/}));
    fireEvent.click(screen.getByRole('button',{name:'Редактировать'}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Сырьё (input)'}));
    fireEvent.click(screen.getByRole('button',{name:'Связать с элементом'}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Продукт (output)'}));
    expect(screen.getByRole('button',{name:'Удалить связь'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Вернуться к схеме'}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Продукт (output)'}));
    fireEvent.click(screen.getByRole('button',{name:'Связать с элементом'}));
    fireEvent.click(screen.getByRole('button',{name:'Слот Сырьё (input)'}));
    expect(screen.getByRole('alert').textContent).toContain('цикл');
    fireEvent.click(screen.getByRole('button',{name:'Отмена связи'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateTemplate',expect.objectContaining({slots:[expect.objectContaining({id:'input',next:'output'}),expect.objectContaining({id:'output',next:null})]})));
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
    fireEvent.click(screen.getByRole('button',{name:'Список (83)'}));fireEvent.change(screen.getByLabelText('Поиск элементов'),{target:{value:'Slot 82'}});fireEvent.click(screen.getByRole('button',{name:/Slot 82 Предмет/}));fireEvent.click(screen.getByText('Технические настройки поля'));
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

describe('Machine identity UI',()=>{
  const machines=[{raw:'<IC2:blockMachine:5>',title:'Компрессор IC2',searchText:'Компрессор IC2'},
    {raw:'<Avaritia:Neutronium_Compressor>',title:'Компрессор нейтрония',searchText:'нейтрония компрессор Avaritia'},
    {raw:'<IC2:blockMachine2:4>',title:'Металлоформовочная машина',searchText:'металлоформовочная'},
    {raw:'<IC2:blockMachine:*>',title:'Wildcard',searchText:'wildcard'},
    {raw:'<IC2:blockMachine:032767>',title:'Wildcard numbered',searchText:'wildcard numbered'}];
  const neutronium:MachineTemplate={...template,id:'neutronium',name:'Компрессор',modId:'Avaritia',adapter:{kind:'custom',template:''},machineItem:{type:'item',code:'Avaritia:Neutronium_Compressor',count:1}};
  const compressor:MachineTemplate={...template,machineItem:{type:'item',code:'IC2:blockMachine:5',count:1}};
  function fixture(){
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[compressor,neutronium,custom],recipes:[]});
    const renderExact=vi.fn((raw:string)=><span data-testid="exact-machine">{raw}</span>);
    render(<MachineWorkspace serverId="hitech" canEdit catalog={machines} renderIcon={icon} renderMachineIdentityIcon={renderExact}/>);
    return renderExact;
  }
  it('shows exact NEI titles and atlas icons rather than ambiguous operation names; searches localized names',async()=>{
    const exact=fixture();await screen.findByRole('button',{name:/Компрессор нейтрония/});
    expect(screen.getByRole('button',{name:/Компрессор IC2/})).toBeTruthy();
    expect(exact).toHaveBeenCalledWith('<IC2:blockMachine:5>');expect(exact).toHaveBeenCalledWith('<Avaritia:Neutronium_Compressor>');
    fireEvent.change(screen.getByLabelText('Поиск механизмов'),{target:{value:'нейтрония'}});
    expect(screen.queryByRole('button',{name:/Компрессор IC2/})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/Компрессор нейтрония/}));expect(screen.getByRole('heading',{name:'Компрессор нейтрония'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'+ Рецепт'}));expect(screen.getByText('Компрессор нейтрония')).toBeTruthy();
  });
  it('binds exact machine picker value and preserves existing operation and adapter',async()=>{
    fixture();await screen.findByRole('button',{name:/Компрессор IC2/});
    fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));
    fireEvent.click(screen.getByRole('button',{name:/Компрессор IC2/}));
    fireEvent.click(screen.getByRole('button',{name:'Редактировать'}));
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.click(screen.getByRole('button',{name:'Изменить предмет'}));
    const picker=screen.getByRole('dialog',{name:'Выбор предмета NEI'});
    expect(within(picker).queryByText('Ввести ID вручную')).toBeNull();
    expect(within(picker).queryByRole('button',{name:/Wildcard/})).toBeNull();
    fireEvent.click(within(picker).getByRole('button',{name:/Компрессор нейтрония/}));
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateTemplate',expect.objectContaining({id:compressor.id,name:compressor.name,adapter:compressor.adapter,machineItem:{type:'item',code:'Avaritia:Neutronium_Compressor',count:1}})));
  });
  it('resolves operation variants automatically from a single exact catalog machine',async()=>{
    const rolling:MachineTemplate={...template,id:'rolling',name:'Прокат',adapter:{...template.adapter,operationId:'ic2.metal_rolling'}};
    const cutting:MachineTemplate={...rolling,id:'cutting',name:'Резка',adapter:{...rolling.adapter,operationId:'ic2.metal_cutting'}};
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[rolling,cutting],recipes:[]});
    const exact=vi.fn(icon);
    render(<MachineWorkspace serverId="hitech" canEdit catalog={itemCatalog} identityCatalog={machines} renderIcon={icon} renderMachineIdentityIcon={exact}/>);
    await screen.findByRole('button',{name:/Металлоформовочная машина Прокат/});
    expect(screen.getByRole('button',{name:/Металлоформовочная машина Резка/})).toBeTruthy();
    expect(exact).toHaveBeenCalledWith('<IC2:blockMachine2:4>');
    expect(screen.getAllByTitle('Иконка недоступна · <IC2:blockMachine2:4>').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Поиск механизмов'),{target:{value:'прокат'}});
    expect(screen.queryByRole('button',{name:/Металлоформовочная машина Резка/})).toBeNull();
  });
  it('fills only empty custom mechanism name and mod from the exact selected NEI item',async()=>{
    fixture();await screen.findByRole('button',{name:/Компрессор IC2/});
    fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));
    fireEvent.click(screen.getByRole('button',{name:'+ Механизм'}));
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    const binding=screen.getByRole('heading',{name:'Предмет механизма'}).closest('section')!;
    fireEvent.click(within(binding).getByRole('button',{name:'Выбрать предмет NEI'}));
    fireEvent.click(within(screen.getByRole('dialog',{name:'Выбор предмета NEI'})).getByRole('button',{name:/Компрессор нейтрония/}));
    expect((screen.getByLabelText('Название механизма') as HTMLInputElement).value).toBe('Компрессор нейтрония');
    expect((screen.getByLabelText('ID мода') as HTMLInputElement).value).toBe('Avaritia');
    fireEvent.change(screen.getByLabelText('Название механизма'),{target:{value:'Мой режим'}});
    fireEvent.click(within(binding).getByRole('button',{name:'Изменить предмет'}));
    fireEvent.click(within(screen.getByRole('dialog',{name:'Выбор предмета NEI'})).getByRole('button',{name:/Компрессор IC2/}));
    expect((screen.getByLabelText('Название механизма') as HTMLInputElement).value).toBe('Мой режим');
    expect((screen.getByLabelText('ID мода') as HTMLInputElement).value).toBe('Avaritia');
  });
  it('can clear a manual binding rather than invent a matching icon',async()=>{
    const exact=fixture();await screen.findByRole('button',{name:/Компрессор IC2/});
    fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));fireEvent.click(screen.getByRole('button',{name:/Компрессор IC2/}));fireEvent.click(screen.getByRole('button',{name:'Редактировать'}));
    fireEvent.click(screen.getByRole('button',{name:/Настройки механизма/}));
    fireEvent.click(screen.getByRole('button',{name:'Отвязать предмет'}));expect(screen.getByText('Предмет не привязан')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Готово'}));
    exact.mockClear();fireEvent.click(screen.getByRole('button',{name:'Сохранить механизм'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateTemplate',expect.objectContaining({machineItem:null})));
  });
});

describe('Avaritia compressor quantities',()=>{
  const compression:MachineTemplate={...template,id:'avaritia-compressor',modId:'Avaritia',name:'Компрессор нейтрония',adapter:{kind:'legacy',template:'mods.avaritia.Compressor.remove({out}); mods.avaritia.Compressor.add({out}, {count}, {input});'},slots:[
    {...template.slots[0],label:'Вход'},
    {...template.slots[1],id:'out',label:'Выход'},
    {id:'count',label:'Кол-во',type:'number',role:'parameter',x:100,y:100,required:true}
  ]};
  const compressionRecipe:MachineRecipe={...recipe,templateId:compression.id,name:'Сингулярность',values:{input:{type:'item',code:'minecraft:grass',count:1},out:{type:'item',code:'Avaritia:Singularity:1',count:1},count:2000}};
  async function editCompression(machine:MachineTemplate,record:MachineRecipe){
    vi.mocked(api.loadMachines).mockResolvedValue({...data,templates:[machine],recipes:[record]});
    open();await screen.findByRole('button',{name:'Конструктор'});fireEvent.click(screen.getByRole('button',{name:'Конструктор'}));
    fireEvent.click(await screen.findByRole('button',{name:/Компрессор нейтрония/}));
    fireEvent.click(await screen.findByRole('button',{name:/Сингулярность/}));
    fireEvent.click(screen.getByRole('button',{name:'Редактировать рецепт'}));
  }
  it('shows 2000 consumption beside input and one distinct output, retains exact old quantity keys on save',async()=>{
    await editCompression(compression,compressionRecipe);
    const input=screen.getByRole('heading',{name:'Что положить'}).closest('section')!;
    const output=screen.getByRole('heading',{name:'Что получить'}).closest('section')!;
    expect((within(input).getByLabelText('Расход на операцию, шт.') as HTMLInputElement).value).toBe('2000');
    expect(within(input).queryByLabelText('Расход, шт.')).toBeNull();
    expect((within(output).getByLabelText('Выход, шт.') as HTMLInputElement).value).toBe('1');
    expect(screen.queryByRole('heading',{name:'Параметры'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Сохранить рецепт'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateRecipe',expect.objectContaining({values:compressionRecipe.values})));
  });
  it('preserves historical nonunit input stack count unless explicitly replaced and normalizes new selected input to one',async()=>{
    const unusual={...compressionRecipe,values:{...compressionRecipe.values,input:{type:'item' as const,code:'minecraft:grass',count:7}}};
    await editCompression(compression,unusual);
    fireEvent.change(screen.getByLabelText('Расход на операцию, шт.'),{target:{value:'3000'}});
    fireEvent.click(screen.getByRole('button',{name:'Сохранить рецепт'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateRecipe',expect.objectContaining({values:{...unusual.values,count:3000}})));
    cleanup();vi.clearAllMocks();await editCompression(compression,unusual);
    const input=screen.getByRole('heading',{name:'Что положить'}).closest('section')!;
    fireEvent.click(within(input).getByRole('button',{name:'minecraft:grass'}));
    fireEvent.click(within(screen.getByRole('dialog',{name:'Выбор предмета NEI'})).getByRole('button',{name:/Обсидиан/}));
    fireEvent.click(screen.getByRole('button',{name:'Сохранить рецепт'}));
    await waitFor(()=>expect(api.changeMachines).toHaveBeenCalledWith('hitech',10,'updateRecipe',expect.objectContaining({values:{...unusual.values,input:{type:'item',code:'minecraft:obsidian',count:1}}})));
  });
  it('keeps generic custom consumption controls and independent parameter unchanged',async()=>{
    const generic={...compression,adapter:{kind:'custom' as const,template:'mods.other.Compressor.add({out},{count},{input});'}};
    await editCompression(generic,compressionRecipe);
    expect((screen.getByLabelText('Расход, шт.') as HTMLInputElement).value).toBe('1');
    expect((screen.getByLabelText('Кол-во') as HTMLInputElement).value).toBe('2000');
    expect(screen.getByRole('heading',{name:'Параметры'})).toBeTruthy();
    expect(screen.queryByLabelText('Расход на операцию, шт.')).toBeNull();
  });
});
