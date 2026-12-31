import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CUBE_FACES, CubeGrid } from './CubeGrid';
import { closestCubeFace, Cube3DPreview, FACE_ROTATIONS } from './Cube3DPreview';

afterEach(cleanup);
const matrices = () => CUBE_FACES.map((_, face) => Array.from({ length: 3 }, (_, r) => Array.from({length:3}, (_, c)=>({raw:r===0&&c===0&&face!==1?'<minecraft:stone>':null}))));
function pointer(target: EventTarget, kind: string, clientX: number, clientY: number) {
  const e = new MouseEvent(kind,{bubbles:true,cancelable:true,clientX,clientY,button:0}); Object.defineProperty(e,'pointerId',{value:1}); Object.defineProperty(e,'pointerType',{value:'touch'}); fireEvent(target,e);
}

test('all six canonical views report the correct current face', () => {
  FACE_ROTATIONS.forEach((value,i)=>expect(closestCubeFace(value)).toBe(i));
});

test('renders true face content and external selection rotates the object', () => {
  const props = {faces:CUBE_FACES,matrices:matrices(),activeFace:0,onSelectFace:vi.fn(),renderFaceGrid:(i:number)=><div>Grid {i}</div>};
  const {container,getByRole,rerender}=render(<Cube3DPreview {...props}/>);
  expect(container.querySelectorAll('.cube-3d-face')).toHaveLength(6);
  expect(within(getByRole('group',{name:/Грань Право/})).getByText('Grid 3')).toBeTruthy();
  rerender(<Cube3DPreview {...props} activeFace={3}/>);
  expect(container.querySelector('.cube-3d-object')?.getAttribute('style')).toContain('--cube-rotation-y: -90deg');
});

test('pointer drag uses full deltas, transforms at most per frame, and does not click a cell', () => {
  const click=vi.fn(); const select=vi.fn(); const renderGrid=vi.fn(i=><div onClick={click}>Grid {i}</div>); const {container,getByRole}=render(<Cube3DPreview faces={CUBE_FACES} matrices={matrices()} activeFace={0} onSelectFace={select} renderFaceGrid={renderGrid}/>);
  const scene=getByRole('group',{name:'Поворот 3D-куба'});
  const face=getByRole('group',{name:/Грань Перед/}); const cell=within(face).getByText('Grid 0'); const obj=container.querySelector('.cube-3d-object')!;
  pointer(cell,'pointerdown',10,10); for(let step=1;step<=100;step++)pointer(scene,'pointermove',10+step,10);
  expect(renderGrid).toHaveBeenCalledTimes(6);
  pointer(scene,'pointerup',110,10);
  expect(Number.parseFloat((obj as HTMLElement).style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(91);
  expect(select).toHaveBeenLastCalledWith(2);
  fireEvent.click(cell,{detail:1}); expect(click).not.toHaveBeenCalled();
  pointer(cell,'pointerdown',10,10);pointer(cell,'pointerup',10,10); fireEvent.click(cell,{detail:1});expect(click).toHaveBeenCalledTimes(1);
});

test('mobile cube edits the correct slots directly and has no duplicate lower grid', () => {
  const click=vi.fn(),drop=vi.fn(),change=vi.fn(),context=vi.fn(); const matrix=Array.from({length:18},()=>Array.from({length:3},()=>({raw:null})));
  const {container,getByRole}=render(<CubeGrid matrix={matrix} mobile cubeParameter={0} onParameter={vi.fn()} cubeRotatable={false} onRotatable={vi.fn()} displayMode="icons" animationsEnabled={false} editorMode="edit" onCellClick={click} onCellDrop={drop} onCellChange={change} onCellContextMenu={context} resolveCellTitle={raw=>raw}/>);
  expect(container.querySelectorAll('.cube-3d-face .grid-cell')).toHaveLength(54);
  expect(container.querySelector('.cube-face-grid')).toBeNull();
  const right=container.querySelector('.cube-3d-face-right')!;
  const cell=right.querySelectorAll('.grid-cell')[4]; fireEvent.click(cell); expect(click).toHaveBeenCalledWith(10,1);
  fireEvent.drop(cell,{dataTransfer:{getData:()=>'<minecraft:sand>'}});expect(drop).toHaveBeenCalledWith(10,1,'<minecraft:sand>');
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(getByRole('button',{name:'Линия'}));expect(container.querySelector('.cube-3d-preview')).toBeNull();expect(container.querySelectorAll('.cube-face-grid .grid-cell')).toHaveLength(54);
  fireEvent.click(getByRole('button',{name:'3D-куб'}));expect(container.querySelector('.cube-face-grid')).toBeNull();
});

// Android can release the child cell's implicit capture when a capture target
// changes. That must not terminate the active drag, even outside the 3D scene.
test('a held finger keeps rotating after child lostpointercapture and outside the face', () => {
  const select=vi.fn(),click=vi.fn(); const {container,getByRole}=render(<Cube3DPreview faces={CUBE_FACES} matrices={matrices()} activeFace={0} onSelectFace={select} renderFaceGrid={i=><div onClick={click}>Grid {i}</div>}/>);
  const cell=within(getByRole('group',{name:/Грань Перед/})).getByText('Grid 0'); const obj=container.querySelector('.cube-3d-object')! as HTMLElement;
  pointer(cell,'pointerdown',10,10); pointer(cell,'pointermove',16,10);
  pointer(cell,'lostpointercapture',16,10);
  for(let i=17;i<=160;i++)pointer(window,'pointermove',i,10);
  expect(select).not.toHaveBeenCalled();
  pointer(window,'pointerup',160,10);
  expect(Number.parseFloat(obj.style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(148.5);
  expect(select).toHaveBeenLastCalledWith(1);
  fireEvent.click(cell,{detail:1});expect(click).not.toHaveBeenCalled();
  pointer(window,'pointermove',220,10);expect(Number.parseFloat(obj.style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(148.5);
});

test('mobile prioritizes the interactive cube before secondary recipe parameters', () => {
  const matrix=Array.from({length:18},()=>Array.from({length:3},()=>({raw:null})));
  const onParameter=vi.fn(), onRotatable=vi.fn();
  const {container,getByRole}=render(<CubeGrid matrix={matrix} mobile cubeParameter={0} onParameter={onParameter} cubeRotatable={false} onRotatable={onRotatable} displayMode="icons" animationsEnabled={false} editorMode="edit" onCellClick={vi.fn()} onCellChange={vi.fn()} onCellContextMenu={vi.fn()} resolveCellTitle={raw=>raw}/>);
  const preview=container.querySelector('.cube-3d-preview')!;
  const parameters=container.querySelector('.cube-parameter-control')!;
  expect(preview.compareDocumentPosition(parameters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(getByRole('spinbutton',{name:'Время крафта, тики'}),{target:{value:'80'}});
  expect(onParameter).toHaveBeenCalledWith(80);
  fireEvent.click(getByRole('checkbox',{name:'Любая ориентация'}));
  expect(onRotatable).toHaveBeenCalledWith(true);
  fireEvent.click(getByRole('button',{name:'Линия'}));
  expect(container.querySelector('.cube-face-grid')).toBeTruthy();
});

test('draft cube inside the mobile dialog rotates from real ingredient and blank cells', () => {
  const matrix=matrices().flat();
  const click=vi.fn(), change=vi.fn();
  const {container,getByRole}=render(<section role="dialog" aria-label="Черновики">
    <CubeGrid matrix={matrix} mobile compactPreview cubeParameter={0} onParameter={vi.fn()} cubeRotatable={true}
      onRotatable={vi.fn()} displayMode="icons" animationsEnabled={false} editorMode="view" onCellClick={click}
      onCellChange={change} onCellContextMenu={vi.fn()} resolveCellTitle={raw=>raw}/>
  </section>);
  const scene=getByRole('group',{name:'Поворот 3D-куба'});
  const object=container.querySelector<HTMLElement>('.cube-3d-object')!;
  const front=container.querySelector('.cube-3d-face-front')!;
  const ingredient=front.querySelector('.grid-cell.is-filled')!;
  const empty=front.querySelector('.grid-cell.is-empty')!;
  pointer(ingredient,'pointerdown',10,10);pointer(window,'pointermove',110,10);pointer(window,'pointerup',110,10);
  expect(Number.parseFloat(object.style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(91);
  expect(container.querySelector('.cube-3d-current')?.textContent).toContain('Лево');
  fireEvent.click(ingredient,{detail:1});
  expect(click).not.toHaveBeenCalled();expect(change).not.toHaveBeenCalled();
  pointer(empty,'pointerdown',100,100);pointer(window,'pointermove',70,150);pointer(window,'pointerup',70,150);
  expect(Number.parseFloat(object.style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(56.5);
  fireEvent.keyDown(scene,{key:'Home'});
  expect(object.style.getPropertyValue('--cube-rotation-y')).toBe('-24deg');
});

test('controls nested inside the rotation surface do not start a drag or intercept arrow keys', () => {
  const select=vi.fn(), tap=vi.fn();
  const {container,getByRole}=render(<section role="dialog"><Cube3DPreview faces={CUBE_FACES} matrices={matrices()} activeFace={0}
    onSelectFace={select} renderFaceGrid={i=><div><button onClick={tap}>Control {i}</button><div role="dialog"><span>Popover {i}</span></div></div>}/></section>);
  const obj=container.querySelector<HTMLElement>('.cube-3d-object')!;
  const control=getByRole('button',{name:'Control 0'});
  pointer(control,'pointerdown',10,10);pointer(window,'pointermove',160,10);pointer(window,'pointerup',160,10);
  fireEvent.keyDown(control,{key:'ArrowRight'});fireEvent.click(control);
  expect(tap).toHaveBeenCalledOnce();
  expect(obj.style.getPropertyValue('--cube-rotation-y')).toBe('-24deg');
  const popover=container.querySelector('.cube-3d-face-front [role="dialog"] span')!;
  pointer(popover,'pointerdown',10,10);pointer(window,'pointermove',160,10);pointer(window,'pointerup',160,10);
  expect(obj.style.getPropertyValue('--cube-rotation-y')).toBe('-24deg');
});


test('all three desktop modes address the same 54 cells without changing recipe data', () => {
  const click=vi.fn(),drop=vi.fn(),change=vi.fn(),context=vi.fn();const matrix=matrices().flat();
  const {container,getByRole}=render(<CubeGrid matrix={matrix} mobile={false} cubeParameter={0} onParameter={vi.fn()} cubeRotatable={false} onRotatable={vi.fn()} displayMode="icons" animationsEnabled={false} editorMode="edit" onCellClick={click} onCellDrop={drop} onCellChange={change} onCellContextMenu={context} resolveCellTitle={raw=>raw}/>);
  expect(getByRole('button',{name:'Линия'}).getAttribute('aria-pressed')).toBe('true');
  for(const name of ['Линия','Развёртка','3D-куб']) {
    fireEvent.click(getByRole('button',{name}));
    expect(container.querySelectorAll('.grid-cell')).toHaveLength(54);
    expect(change).not.toHaveBeenCalled();
    const right=container.querySelector('[data-face="right"]')!;
    const cell=right.querySelectorAll('.grid-cell')[4];fireEvent.click(cell);expect(click).toHaveBeenLastCalledWith(10,1);
    fireEvent.drop(cell,{dataTransfer:{getData:()=>'<minecraft:sand>'}});expect(drop).toHaveBeenLastCalledWith(10,1,'<minecraft:sand>');
  }
  fireEvent.click(getByRole('button',{name:'Развёртка'}));
  expect([...container.querySelectorAll('.cube-face-grid-net [data-face]')].map(f=>f.getAttribute('data-face'))).toEqual(['top','back','left','front','right','bottom']);
});

test('edit-mode left-mouse drag on a real ingredient rotates, only a short click edits', () => {
  const click=vi.fn(),change=vi.fn();const matrix=matrices().flat();
  const {container}=render(<CubeGrid matrix={matrix} mobile={false} cubeParameter={0} onParameter={vi.fn()} cubeRotatable={false} onRotatable={vi.fn()} displayMode="icons" animationsEnabled={false} editorMode="edit" onCellClick={click} onCellChange={change} onCellContextMenu={vi.fn()} resolveCellTitle={raw=>raw}/>);
  fireEvent.click(within(container).getByRole('button',{name:'3D-куб'}));
  function left(target:EventTarget,kind:string,x:number) {
    const e=new MouseEvent(kind,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:10});Object.defineProperty(e,'pointerId',{value:2});Object.defineProperty(e,'pointerType',{value:'mouse'});fireEvent(target,e);
  }
  const object=container.querySelector<HTMLElement>('.cube-3d-object')!;const item=container.querySelector('.cube-3d-face-front .grid-cell.is-filled')!;
  left(item,'pointerdown',10);left(window,'pointermove',110);left(window,'pointerup',110);fireEvent.click(item,{detail:1});
  expect(Number.parseFloat(object.style.getPropertyValue('--cube-rotation-y'))).toBeCloseTo(91);
  expect(click).not.toHaveBeenCalled();expect(change).not.toHaveBeenCalled();
  left(item,'pointerdown',10);left(window,'pointermove',12);left(window,'pointerup',12);fireEvent.click(item,{detail:1});
  expect(click).toHaveBeenCalledTimes(1);expect(click).toHaveBeenCalledWith(0,0);expect(change).not.toHaveBeenCalled();
});


test('right click on a filled cell opens quantity editing in every view, never clears the stack', () => {
  const change=vi.fn(),context=vi.fn();const matrix=matrices().flat();matrix[0][0].raw='<minecraft:stone> * 64';
  const {container,getByRole,getByLabelText}=render(<CubeGrid matrix={matrix} mobile={false} cubeParameter={0} onParameter={vi.fn()} cubeRotatable={false} onRotatable={vi.fn()} displayMode="icons" animationsEnabled={false} editorMode="edit" onCellClick={vi.fn()} onCellChange={change} onCellContextMenu={context} resolveCellTitle={raw=>raw}/>);
  for(const name of ['Линия','Развёртка','3D-куб']) {
    fireEvent.click(getByRole('button',{name}));const cell=container.querySelector('[data-face="front"] .grid-cell.is-filled')!;
    fireEvent.contextMenu(cell);expect(getByRole('dialog',{name:'Варианты ингредиента'})).toBeTruthy();
    const count=getByLabelText('Количество варианта 1') as HTMLInputElement;expect(count.value).toBe('64');
    fireEvent.change(count,{target:{value:'17'}});fireEvent.keyDown(count,{key:'Enter'});
    expect(change).toHaveBeenLastCalledWith(0,0,'<minecraft:stone> * 17');expect(context).not.toHaveBeenCalled();
    fireEvent.contextMenu(cell,{ctrlKey:true});expect(context).toHaveBeenLastCalledWith(0,0,expect.anything());context.mockClear();
  }
});
