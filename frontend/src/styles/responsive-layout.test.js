import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const baseCss = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8');

describe('responsive layout guardrails', () => {
  it('prevents utility and panel header actions from overlapping', () => {
    expect(baseCss).toMatch(/\.utility-bar\s*\{[^}]*flex-wrap:\s*wrap;/s);
    expect(baseCss).toMatch(/\.app-workspace-nav\s*\{[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto;/s);
    expect(baseCss).toMatch(/\.panel-header\s*\{[^}]*min-width:\s*0;/s);
    expect(baseCss).toMatch(/\.panel-actions\s*\{[^}]*flex-wrap:\s*wrap;/s);
  });

  it('keeps the NEI and recipe grid inside bounded scroll zones', () => {
    expect(baseCss).toMatch(/\.nei-list\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*max-width:\s*100%;[^}]*overflow:\s*auto;/s);
    expect(baseCss).toMatch(/\.recipe-builder-grid\s*\{[^}]*width:\s*100%;[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/s);
    expect(baseCss).toMatch(/\.grid-scroll-zone\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;[^}]*overflow:\s*auto;/s);
  });

  it('keeps server actions visible and tappable on coarse pointers', () => {
    expect(baseCss).toMatch(/@media\s*\(hover:\s*none\),\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.server-card-actions\s*\{[^}]*opacity:\s*1;/s);
    expect(baseCss).toMatch(/@media\s*\(hover:\s*none\),\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.action-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
  });

  it('keeps the file picker in the keyboard focus order', () => {
    expect(baseCss).not.toMatch(/\.file-drop-zone input\s*\{[^}]*display:\s*none;/s);
    expect(baseCss).toMatch(/\.file-drop-zone input\s*\{[^}]*position:\s*absolute;[^}]*clip-path:\s*inset\(50%\);/s);
    expect(baseCss).toMatch(/\.file-drop-zone:focus-within\s*\{[^}]*outline:/s);
  });
});
