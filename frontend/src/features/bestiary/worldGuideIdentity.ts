import type { BestiaryCall } from './script';

// Pure document identity helpers. No reference datasets are loaded here.
export function literalDimensionId(records:BestiaryCall[]):number|undefined {
  const declarations=records.filter(c=>c.name==='addDimension');
  if(!declarations.length) return undefined;
  const ids=declarations.map(c=>{
    const arg=c.args[3];
    return c.editable&&c.args[0]?.kind==='string'&&arg?.kind==='number'&&/^-?(?:0|[1-9]\d*)$/.test(arg.raw)&&Number.isSafeInteger(Number(arg.raw))?Number(arg.raw):null;
  });
  const id=ids[0];
  return id!==null&&ids.every(v=>v===id)?id:undefined;
}

export function resourceArticleId(id:number):string {
  return 'cubix_world_resources_'+(id<0?'minus_':'')+Math.abs(id);
}

export function trustedSourceLink(value:string):string|undefined {
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:undefined;
  } catch {return undefined;}
}
