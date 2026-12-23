import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { EntitiesPage } from './EntitiesPage';
import { cubixBosses } from '../cubix-rpg/bossCatalog';
import { entityCategoryCount, entityReferences, filterEntityReferences } from './entityCatalog';

afterEach(cleanup);

test('keeps 16 exact CubixRPG IDs in addition to the evidenced reference IDs', () => {
  const ids = [...cubixBosses.map(boss => boss.entityId), ...entityReferences.map(entity => entity.entityId)];
  expect(ids).toHaveLength(48);
  expect(new Set(ids).size).toBe(48);
  expect(['dragons', 'bosses', 'mobs', 'other'].map(category => entityCategoryCount(category as 'dragons' | 'bosses' | 'mobs' | 'other'))).toEqual([7, 17, 17, 7]);
  expect(filterEntityReferences('dragons', 'EnderDragon').map(entity => entity.entityId)).toEqual(['EnderDragon', 'DraconicEvolution.EnderDragon']);
  expect(filterEntityReferences('other', 'DragonMount')[0].mod).toBeNull();
});

test('switches and searches categories, preserving the 16 ranked bosses and showing unknown data honestly', () => {
  render(<EntitiesPage />);
  expect(screen.getByRole('heading', { name: 'Сущности' })).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(17);
  expect(screen.getByText('WitherBoss')).toBeTruthy();
  expect(screen.getByText('cubixrpg.EntityLordOfScourge')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Без редкости 1' }));
  expect(screen.getByRole('article')).toBeTruthy();
  expect(within(screen.getByRole('article')).getByText('WitherBoss')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Драконы 7' }));
  expect(screen.getAllByRole('article')).toHaveLength(7);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'DraconicEvolution' } });
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByText('DraconicEvolution.ChaosGuardian')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Мобы 17' }));
  expect(screen.getAllByRole('article')).toHaveLength(17);
  expect(screen.getByText('PigZombie')).toBeTruthy();
  expect(screen.getByText('Thaumcraft.Pech')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Прочее 7' }));
  expect(screen.getAllByRole('article')).toHaveLength(7);
  expect(screen.getByText('testdummy.Dummy')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'DragonMount' } });
  expect(screen.getByRole('article')).toBeTruthy();
  expect(within(screen.getByRole('article')).getByText('Неизвестно')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Боссы 17' }));
  expect(screen.getAllByRole('article')).toHaveLength(17);
});

test('localizes categories, source descriptions and reference names in English', () => {
  render(<EntitiesPage language="en" />);
  expect(screen.getByRole('heading', { name: 'Entities' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dragons 7' }));
  expect(screen.getByRole('heading', { name: 'Chaos Guardian' })).toBeTruthy();
  expect(screen.getAllByText('Blacklist · cae_spawners_gameplay.cfg')).toHaveLength(7);
});
