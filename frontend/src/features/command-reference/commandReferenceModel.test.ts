import { describe,expect,it } from 'vitest';
import { blankEntry, filterCommands,getParameters,parseImport,hasDangerousOperation, type CommandEntry,type CommandFilters } from './commandReferenceModel';
const entry=(p:Partial<CommandEntry>):CommandEntry=>({...blankEntry(),id:'base',category:'Рыбалка',command:'/example lake create <name>',description:'Создать озеро',...p});
const base:CommandFilters={query:'',category:'',status:'active',scope:'all',favoritesOnly:false};
describe('command reference',()=>{
 it('searches syntax, Russian descriptions and example lines',()=>{
  const e=entry({examples:['/example lake create Vinyl']});
  expect(filterCommands([e],{...base,query:'озеро vinyl'},new Set())).toEqual([e]);
  expect(filterCommands([e],{...base,query:'другое'},new Set())).toEqual([]);
 });
 it('hides archives by default and supports combined server scope',()=>{
  const live=entry({scope:'both'}),arc=entry({id:'archived',status:'archive',scope:'pc'});
  expect(filterCommands([live,arc],{...base,scope:'pc'},new Set())).toEqual([live]);
  expect(filterCommands([live,arc],{...base,status:'archive'},new Set())).toEqual([arc]);
  expect(filterCommands([live,arc],{...base,favoritesOnly:true},new Set(['base']))).toEqual([live]);
 });
 it('does not interpret a registry identifier as a placeholder',()=>{
  const p=getParameters('/example ban [hand/info] [data]? <minecraft:stone:0>');
  expect(p.map(x=>[x.name,x.optional])).toEqual([['hand/info',false],['data',true]]);
 });
 it('validates import IDs and destructive operations',()=>{
  const e=entry({});
  expect(parseImport({entries:[e]})).toEqual([e]);
  expect(()=>parseImport({entries:[e,e]})).toThrow();
  expect(hasDangerousOperation('/example realm forceDelete <nickname>')).toBe(true);
  expect(hasDangerousOperation('/example world list [entity/tile]')).toBe(false);
 });
});
