import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { ResourceColorPalette } from './ResourceColorPalette';
import type { ResourceAppearance } from '../../services/api/resourceCatalog';

afterEach(cleanup);
const palette=[{color:'green',shade:'green',hex:'#00ff00',share:1}];
const face={palette,other_share:0,pixel_samples:256,coverage:1,translucent_share:0};
const model:ResourceAppearance={source:'nei3d_exact',geometry_type:'cube_like',dimensions:[1,1,1],palette,sample_resolution:16,faces:{top:face,bottom:face,front:face,back:face,left:face,right:face}};

describe('NEI 3D resource appearance',()=>{
  it('renders six real directions and filters the selected direction',()=>{
    const onFilter=vi.fn();render(<ResourceColorPalette appearance={model} onFilter={onFilter}/>);
    expect(screen.getByRole('region',{name:'Внешний вид 3D'})).toBeTruthy();
    const decimal={...model,palette:[{...palette[0],share:.742}]};
    const {unmount,container}=render(<ResourceColorPalette appearance={decimal} onFilter={vi.fn()}/>);
    expect((container.querySelector('.resource-model-bar span') as HTMLElement).style.width).toBe('74.2%');unmount();
    const top=screen.getByText('Верх',{exact:true}).parentElement!;
    fireEvent.click(within(top).getByRole('button'));
    expect(onFilter).toHaveBeenCalledWith('face_top:green');
    for (const label of ['Низ','Левая','Правая','Передняя','Задняя'])expect(screen.getByText(label,{exact:true})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Кубическая форма'}));
    expect(onFilter).toHaveBeenCalledWith('geometry:cube_like');
  });
  it('does not pretend a flat sprite has six physical faces',()=>{
    render(<ResourceColorPalette appearance={{...model,geometry_type:'flat',dimensions:null,faces:{}}} onFilter={vi.fn()}/>);
    expect(screen.queryByText('Верх',{exact:true})).toBeNull();
    expect(screen.getByText(/нет шести независимых граней/)).toBeTruthy();
  });
  it('explicitly marks absent projections',()=>{
    render(<ResourceColorPalette appearance={{...model,faces:{top:face}}} onFilter={vi.fn()}/>);
    expect(screen.getAllByText('Нет наблюдаемой поверхности')).toHaveLength(5);
  });
});
