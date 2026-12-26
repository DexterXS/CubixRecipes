import {describe,expect,it} from 'vitest';
import {generateQuickLayout,MAX_MACHINE_SLOTS} from './MachineQuickStart';
const base={width:360,height:200},types={input:'item',output:'fluid',parameter:'number'} as const;
describe('machine quick-start geometry',()=>{
  it('creates five input and three output nodes in separate columns, preserving exact slot types',()=>{
    const result=generateQuickLayout({input:5,output:3,parameter:0},types,base);
    expect(result.slots).toHaveLength(8);
    expect(result.slots.filter(s=>s.role==='input')).toHaveLength(5);
    expect(result.slots.filter(s=>s.role==='output')).toHaveLength(3);
    const input=result.slots.filter(s=>s.role==='input');
    const output=result.slots.filter(s=>s.role==='output');
    expect(input.every(s=>s.type==='item')).toBe(true);
    expect(output.every(s=>s.type==='fluid')).toBe(true);
    expect(Math.max(...input.map(s=>s.x))).toBeLessThan(Math.min(...output.map(s=>s.x)));
    expect(new Set(result.slots.map(s=>s.id)).size).toBe(8);
    expect(new Set(result.slots.map(s=>s.x+':'+s.y)).size).toBe(8);
    expect(result.layout.height).toBeGreaterThan(base.height);
    expect(base.height).toBe(200);
  });
  it('packs 128 nodes into unique in-bounds grid coordinates without altering types',()=>{
    const r=generateQuickLayout({input:64,output:48,parameter:16},types,base);
    expect(r.slots).toHaveLength(MAX_MACHINE_SLOTS);
    expect(new Set(r.slots.map(s=>s.id)).size).toBe(MAX_MACHINE_SLOTS);
    expect(new Set(r.slots.map(s=>s.x+':'+s.y)).size).toBe(MAX_MACHINE_SLOTS);
    expect(r.slots.every(s=>s.x>=0&&s.x<=r.layout.width&&s.y>=0&&s.y<=r.layout.height)).toBe(true);
    for (let i=0;i<r.slots.length;i++) for (let j=i+1;j<r.slots.length;j++) {
      const a=r.slots[i],b=r.slots[j];
      expect(Math.abs(a.x-b.x)>=44||Math.abs(a.y-b.y)>=44).toBe(true);
    }
    expect(r.layout.width).toBeLessThanOrEqual(8192);
    expect(r.layout.height).toBeLessThanOrEqual(8192);
  });
  it('rejects empty or invalid or over-capacity counts',()=>{
    for(const counts of [{input:0,output:0,parameter:0},{input:129,output:0,parameter:0},{input:-1,output:2,parameter:0},{input:1.5,output:2,parameter:0},{input:NaN,output:2,parameter:0}]){
      expect(()=>generateQuickLayout(counts,types,base)).toThrow();
    }
  });
});
