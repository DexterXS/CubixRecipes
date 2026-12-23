import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { McpPanel } from './McpPanel';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
test('issues one-time server-scoped config without persisting token and hides it on request',async()=>{
  const key={id:'key1',label:'Jarvis',server:'hitech',created_at:1,expires_at:2000000000};
  let issued=false;
  const fetch=vi.fn(async(_url:string,init:RequestInit)=>{
    expect((init.headers as Record<string,string>)['X-Server-Id']).toBe('hitech');
    if(init.method==='POST'){issued=true;return new Response(JSON.stringify({...key,token:'one-time-secret'}));}
    return new Response(JSON.stringify({keys:issued?[key]:[]}));
  });
  vi.stubGlobal('fetch',fetch);
  render(<McpPanel serverId="hitech"/>);
  fireEvent.click(screen.getByRole('button',{name:'Создать ключ'}));
  await waitFor(()=>expect(screen.getByLabelText('Конфигурация MCP')).toBeTruthy());
  const config=JSON.parse((screen.getByLabelText('Конфигурация MCP') as HTMLTextAreaElement).value);
  expect(config.mcp.servers.CubixRecipes.headers.Authorization).toBe('Bearer one-time-secret');
  expect(JSON.stringify(localStorage)).not.toContain('one-time-secret');
  fireEvent.click(screen.getByRole('button',{name:'Скрыть ключ'}));
  expect(screen.queryByLabelText('Конфигурация MCP')).toBeNull();
  expect(screen.getByText('Jarvis')).toBeTruthy();
});
