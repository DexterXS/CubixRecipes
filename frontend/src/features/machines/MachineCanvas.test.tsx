import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {MachineCanvas} from './MachineCanvas';
import type {MachineTemplateDraft} from './model';
const template:Pick<MachineTemplateDraft,'layout'|'slots'>={layout:{width:360,height:200},slots:[
  {id:'input',label:'Руда',role:'input',type:'item',x:60,y:70,required:true},
  {id:'output',label:'Слиток',role:'output',type:'item',x:260,y:70,required:true}
]};
function pointer(el:Element,type:string,x:number,y:number,pointerType='touch',pointerId=1){
  const ev=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
  Object.defineProperties(ev,{pointerType:{value:pointerType},pointerId:{value:pointerId}});
  fireEvent(el,ev);
}
function setup(moveMode=false){
  const onMove=vi.fn(),onSelect=vi.fn();
  const view=render(<MachineCanvas template={template} onMove={onMove} onSelect={onSelect} moveMode={moveMode}/>);
  const area=screen.getByLabelText('Схема механизма');
  vi.spyOn(area,'getBoundingClientRect').mockReturnValue({width:360,height:200,left:0,top:0,right:360,bottom:200,x:0,y:0,toJSON:()=>({})});
  return {view,onMove,onSelect,slot:screen.getByRole('button',{name:'Слот Руда (input)'})};
}
afterEach(()=>{cleanup();vi.restoreAllMocks()});
describe('graphical machine canvas',()=>{
  it('leaves normal touch gestures for scrolling and tap selection',()=>{
    const {slot,onMove,onSelect}=setup();
    pointer(slot,'pointerdown',60,70);
    pointer(slot,'pointermove',140,95);
    pointer(slot,'pointerup',140,95);
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.click(slot,{detail:1});
    expect(onSelect).toHaveBeenCalledWith('input');
  });
  it('moves touch slots only in explicit move mode and does not accidentally open inspector after drag',()=>{
    const {slot,onMove,onSelect}=setup(true);
    pointer(slot,'pointerdown',60,70);
    pointer(slot,'pointermove',62,71);
    expect(onMove).not.toHaveBeenCalled();
    pointer(slot,'pointermove',120,90);
    expect(onMove).toHaveBeenLastCalledWith('input',120,90);
    pointer(slot,'pointermove',800,-100);
    expect(onMove).toHaveBeenLastCalledWith('input',360,0);
    pointer(slot,'pointerup',800,-100);
    fireEvent.click(slot,{detail:1});
    expect(onSelect).not.toHaveBeenCalled();
    pointer(slot,'pointerdown',60,70);
    pointer(slot,'pointerup',60,70);
    fireEvent.click(slot,{detail:1});
    expect(onSelect).toHaveBeenCalledWith('input');
  });
  it('keeps mouse drag and keyboard precise movement available',()=>{
    const {slot,onMove}=setup();
    pointer(slot,'pointerdown',60,70,'mouse');
    pointer(slot,'pointermove',80,70,'mouse');
    pointer(slot,'pointerup',80,70,'mouse');
    expect(onMove).toHaveBeenLastCalledWith('input',80,70);
    fireEvent.keyDown(slot,{key:'ArrowRight'});
    expect(onMove).toHaveBeenLastCalledWith('input',70,70);
    fireEvent.keyDown(slot,{key:'ArrowUp',shiftKey:true});
    expect(onMove).toHaveBeenLastCalledWith('input',60,69);
  });
  it('ignores a second pointer and stops drag when cancelled',()=>{
    const {slot,onMove}=setup(true);
    pointer(slot,'pointerdown',60,70,'touch',1);
    pointer(slot,'pointermove',100,70,'touch',2);
    expect(onMove).not.toHaveBeenCalled();
    pointer(slot,'pointercancel',60,70,'touch',1);
    pointer(slot,'pointermove',100,70,'touch',1);
    expect(onMove).not.toHaveBeenCalled();
  });
});
