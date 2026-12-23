import { expect,test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const sheet = readFileSync(resolve(process.cwd(),'src/components/WorkbenchGrid.css'),'utf8');

// Layout contract: the trigger is an in-flow grid item in a dedicated row.
// JSDOM cannot measure bounding boxes; guard the CSS row relationship itself.
test('ordinary craft settings trigger reserves a row distinct from grid and result',()=>{
  const rule=(selector:string)=>sheet.split(selector+' {')[1]?.split('}')[0]??'';
  const trigger=rule('.recipe-craft-board.ordinary-board > .craft-board-menu');
  expect(trigger).toContain('position: relative');
  expect(trigger).toContain('grid-column: 1 / -1');
  expect(trigger).toContain('grid-row: 1');
  expect(rule('.recipe-craft-board.ordinary-board > .grid-wrap')).toContain('grid-row: 2');
  expect(rule('.recipe-craft-board.ordinary-board > .craft-output-column')).toContain('grid-row: 2');
  expect(rule('.recipe-craft-board.ordinary-board > .craft-recipe-nav')).toContain('grid-row: 3');
});
