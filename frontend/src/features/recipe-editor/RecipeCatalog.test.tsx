// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RecipeCatalog } from './RecipeCatalog';

const api = vi.hoisted(() => ({ browse: vi.fn() }));
vi.mock('../../services/api/recipes', () => ({ browseRecipes: api.browse }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test('shows filterable compact catalog and opens a selected recipe by uid', async () => {
  api.browse.mockResolvedValue({
    items: [{ recipe_uid: 'r-1', recipe_type: 'ct_shaped', output_raw: 'minecraft:bread', output_amount: 2, grid_w: 2, grid_h: 2, station: 'inventory' }],
    station: 'all', q: '', page: 1, page_size: 30, total: 1, pages: 1,
    category_counts: { all: 1, inventory: 1 }
  });
  const open = vi.fn();
  render(<RecipeCatalog onOpenRecipe={open} />);
  fireEvent.click(screen.getByRole('button', { name: /Каталог рецептов/i }));
  await waitFor(() => expect(screen.getByText('minecraft:bread ×2')).toBeTruthy());
  expect(screen.getAllByText(/Подходит для инвентаря 2×2/).length).toBeGreaterThan(1);
  fireEvent.click(screen.getByRole('button', { name: /Открыть minecraft:bread/i }));
  await waitFor(() => expect(open).toHaveBeenCalledWith('r-1'));
});

test('renders real localized output and existing atlas/icon callback with exact item raw', async () => {
  api.browse.mockResolvedValue({
    items: [{ recipe_uid: 'r-2', recipe_type: 'ct_shaped', output_raw: '<minecraft:planks> * 4', display_ru: 'Доски', display_en: 'Planks', icon_url: '/api/icons/planks', output_amount: 4, grid_w: 1, grid_h: 1, station: 'inventory' }],
    station: 'all', q: '', page: 1, page_size: 30, total: 1, pages: 1
  });
  const renderIcon = vi.fn(() => <span data-testid="recipe-actual-icon" />);
  render(<RecipeCatalog onOpenRecipe={vi.fn()} renderOutputIcon={renderIcon} />);
  fireEvent.click(screen.getByRole('button', { name: /Каталог рецептов/i }));
  await waitFor(() => expect(screen.getByText('Доски ×4')).toBeTruthy());
  expect(screen.getByText('<minecraft:planks>')).toBeTruthy();
  expect(screen.getByTestId('recipe-actual-icon')).toBeTruthy();
  expect(renderIcon).toHaveBeenCalledWith('<minecraft:planks>', '/api/icons/planks', 'Доски');
});
