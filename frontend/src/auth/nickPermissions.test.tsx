import { cleanup, fireEvent, render,screen,within } from '@testing-library/react';
import { afterEach, describe,expect,it,vi } from 'vitest';
import { can,canManageNickSettings } from './permissions';
import {buildWorkspaceNavigation} from '../app/workspaceNavigation';
import {AppWorkspaceNav} from '../app/AppWorkspaceNav';
import {MobileAppMenu} from '../features/mobile-shell/MobileAppMenu';
import {TechnicalPanelShell} from '../features/diagnostics/TechnicalPanelShell';
import type {AuthUser,UserRole} from '../types';
const user=(role:UserRole,permissions?:string[],is_root_admin=false):AuthUser=>({id:42,email:'nicks@example.org',name:'Test',avatar_url:null,role,permissions,is_root_admin});
const fullLegacy={canCreateTemplates:true,canEditRecipes:true,canManageCloudFiles:true,canManageTasks:true,canUseTechnicalPanel:true};
afterEach(()=>{cleanup();window.history.replaceState({},'','/');});
describe('nick directory wiring',()=>{
  it('fails closed across the legacy rank hierarchy',()=>{
    for(const role of ['default','helper','junior_moderator','moderator','senior_moderator','junior_admin','admin','senior_admin','deputy_manager','manager'] as const){
      expect(can(user(role),'tab:nicks')).toBe(false);
      expect(can(user(role),'nicks:export')).toBe(false);
      expect(can(user(role,['tab:editor']),'tab:nicks')).toBe(false);
    }
    expect(can(user('default',[],true),'tab:nicks')).toBe(true);
    expect(can(user('default',[],true),'nicks:export')).toBe(true);
  });
  it('separates viewing and export, including revocation of the tab itself',()=>{
    expect(can(user('moderator',['tab:nicks']),'tab:nicks')).toBe(true);
    expect(can(user('moderator',['tab:nicks']),'nicks:export')).toBe(false);
    expect(can(user('moderator',['nicks:export']),'nicks:export')).toBe(false);
    expect(can(user('moderator',['tab:nicks','nicks:export']),'nicks:export')).toBe(true);
  });
  it('shows the same explicitly granted tab on desktop and phone',()=>{
    const click=vi.fn();
    const hidden=buildWorkspaceNavigation('ru', {...fullLegacy,allowedTabs:['editor']});
    expect(hidden.some(t=>t.id==='nicks')).toBe(false);
    const tabs=buildWorkspaceNavigation('ru',{...fullLegacy,allowedTabs:['editor','nicks']});
    expect(tabs.map(t=>t.id)).toEqual(['editor','nicks']);
    expect(buildWorkspaceNavigation('en',{...fullLegacy,allowedTabs:['nicks']})[0].label).toBe('Nicknames');
    render(<><AppWorkspaceNav tabs={tabs} activeTab="editor" onSelectTab={click}/><MobileAppMenu appName="CubixRecipes" userEmail="test@example.org" userRole="Модератор" tabs={tabs} activeTab="editor" language="ru" canManageSettings={false} canOpenSettings={false} onLanguageChange={()=>{}} onOpenSettings={()=>{}} onLogout={async()=>{}} onSelectTab={click}/></>);
    fireEvent.click(screen.getByTestId('workspace-tab-nicks'));
    fireEvent.click(screen.getByLabelText('mobile-app-menu'));
    fireEvent.click(within(screen.getByLabelText('mobile-app-navigation')).getByRole('button',{name:'Ники'}));
    expect(click.mock.calls).toEqual([['nicks'],['nicks']]);
  });
  it('restricts settings to the appropriate administrators and both permissions',()=>{
    for(const role of ['admin','senior_admin','deputy_manager','manager'] as const){
      expect(canManageNickSettings(user(role,['tab:technical','settings:manage']))).toBe(true);
      expect(canManageNickSettings(user(role,['tab:technical']))).toBe(false);
      expect(canManageNickSettings(user(role,['settings:manage']))).toBe(false);
    }
    expect(canManageNickSettings(user('junior_admin',['tab:technical','settings:manage']))).toBe(false);
    expect(canManageNickSettings(user('default',[],true))).toBe(true);
  });
  it('does not render a hidden technical settings panel; allows navigating to the granted section',()=>{
    const select=vi.fn();
    const mk=(allowed:boolean)=> <TechnicalPanelShell title="Техническая панель" activeSection="nickSettings" sections={[{id:'overview',label:'Диагностика',description:'Состояние',visible:true},{id:'nickSettings',label:'Ники · подключение',description:'Источник и доступ',visible:allowed}]} onSelectSection={select}><div>Секретные параметры</div></TechnicalPanelShell>;
    const rendered=render(mk(false));
    expect(screen.queryByText('Секретные параметры')).toBeNull();
    expect(screen.queryByLabelText('debug-section-nickSettings')).toBeNull();
    rendered.rerender(mk(true));
    expect(screen.getByText('Секретные параметры')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Разделы технической панели'));
    fireEvent.click(screen.getByLabelText('debug-section-nickSettings'));
    expect(select).toHaveBeenLastCalledWith('nickSettings');
  });
});
