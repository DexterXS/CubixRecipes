import { expect,test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css=readFileSync(resolve(process.cwd(),'src/styles.css'),'utf8');
const mobile=readFileSync(resolve(process.cwd(),'src/features/recipe-editor/mobile/MobileCraftsWorkspace.css'),'utf8');

test('draft controls adapt to panel width instead of viewport width',()=>{
  expect(css).toContain('container: draft-items / inline-size');
  expect(css).toContain('"search search settings" "sort group group" "pager pager pager"');
  expect(css).toContain('@container draft-items (min-width: 660px)');
  expect(css).toContain('.draft-filter-grid > input { grid-area: search; width: 100%; min-width: 0; }');
  expect(mobile).toContain('"pager pager pager"');
});
test('narrow selection bar reserves the full width for export and retains clear action',()=>{
  expect(css).toContain('"count clear" "hint hint" "mode mode" "export export"');
  expect(css).toContain('grid-area: export; min-width: 0; white-space: normal');
  expect(css).toContain('grid-area: clear; width: 32px; min-width: 32px');
  expect(css).toContain('@container draft-items (min-width: 700px)');
});
