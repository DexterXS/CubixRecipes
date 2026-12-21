import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { NeiModFilter } from './NeiModFilter';
import { useNeiModFilter } from './useNeiModFilter';

type Entry = { key: string; displayRu: string; displayEn: string };

const entries: Entry[] = [
  { key: 'minecraft:stone', displayRu: 'Камень', displayEn: 'Stone' },
  { key: 'appliedenergistics2:cell', displayRu: 'Ячейка', displayEn: 'Cell' },
  { key: 'avaritia:infinity_ingot', displayRu: 'Слиток', displayEn: 'Ingot' }
];

function FilterHarness() {
  const filter = useNeiModFilter(entries, { serverId: 'component-test', userKey: 'component-user' });
  return (
    <>
      <NeiModFilter
        {...filter}
        renderIcon={() => null}
      />
      <output aria-label="selected-mods">{[...filter.selectedIds].join(',')}</output>
    </>
  );
}

describe('NeiModFilter', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  test('opens a portal menu and toggles a checkbox only once', () => {
    window.localStorage.clear();
    render(<FilterHarness />);

    fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
    const menu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
    const minecraft = within(menu).getByRole('checkbox', { name: 'Minecraft' }) as HTMLInputElement;
    expect(minecraft.checked).toBe(true);

    fireEvent.click(minecraft);
    expect(minecraft.checked).toBe(false);
    expect(screen.getByLabelText('selected-mods').textContent).not.toContain('minecraft');

    fireEvent.click(minecraft);
    expect(minecraft.checked).toBe(true);
  });

  test('searches mods independently and applies bulk actions to found rows', () => {
    window.localStorage.clear();
    render(<FilterHarness />);
    fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
    const menu = screen.getByRole('dialog', { name: 'Фильтр по модам' });

    fireEvent.change(within(menu).getByRole('searchbox', { name: 'Поиск модов' }), { target: { value: 'applied energistics' } });
    expect(within(menu).getByRole('checkbox', { name: 'Applied Energistics 2' })).toBeTruthy();
    expect(within(menu).queryByRole('checkbox', { name: 'Minecraft' })).toBeNull();

    fireEvent.click(within(menu).getByRole('button', { name: 'Снять с найденных' }));
    expect(screen.getByLabelText('selected-mods').textContent).not.toContain('appliedenergistics2');
    expect(screen.getByLabelText('selected-mods').textContent).toContain('minecraft');
  });

  test('selects only one mod and reset returns to all mods', () => {
    window.localStorage.clear();
    render(<FilterHarness />);
    fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
    const menu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Только Applied Energistics 2' }));
    expect(screen.getByLabelText('selected-mods').textContent).toBe('appliedenergistics2');

    fireEvent.click(within(menu).getByRole('button', { name: 'Сбросить' }));
    expect(screen.getByLabelText('selected-mods').textContent).toContain('minecraft');
    expect(screen.getByLabelText('selected-mods').textContent).toContain('avaritia');
  });

  test('keeps the internal mod search after closing and reopening the menu', async () => {
    window.localStorage.clear();
    render(<FilterHarness />);
    fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
    const menu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
    fireEvent.change(within(menu).getByRole('searchbox', { name: 'Поиск модов' }), { target: { value: 'minecraft' } });
    fireEvent.click(menu.querySelector('button.primary-button') as HTMLButtonElement);
    await new Promise((resolve) => window.setTimeout(resolve, 150));

    fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
    expect((within(screen.getByRole('dialog', { name: 'Фильтр по модам' })).getByRole('searchbox', { name: 'Поиск модов' }) as HTMLInputElement).value).toBe('minecraft');
  });
});
