import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { EntitiesPage } from '../entity-catalog/EntitiesPage';

afterEach(cleanup);

test('shows the dated read-only source, filters, and complete known boss stats', () => {
  render(<EntitiesPage />);
  expect(screen.getByText('🔒 Только просмотр')).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(17);
  fireEvent.click(screen.getByRole('button', { name: 'Высший 4' }));
  expect(screen.getAllByRole('article')).toHaveLength(4);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'EntityLordOfScourge' } });
  const card = screen.getByRole('article');
  expect(within(card).getByRole('heading', { name: 'Повелитель плети' })).toBeTruthy();
  expect(within(card).getByText(/500\s000/)).toBeTruthy();
  expect(within(card).getByText('98%')).toBeTruthy();
  expect(within(card).getByText('85%')).toBeTruthy();
  expect(within(card).getByText('95%')).toBeTruthy();
  expect(within(card).getByText('cubixrpg.EntityLordOfScourge')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Mermaid' } });
  expect(screen.getByText('Боссы не найдены.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Все 17' }));
  expect(screen.getByRole('heading', { name: 'Русалка' })).toBeTruthy();
  const ritual = screen.getByRole('article').querySelector('details')!;
  fireEvent.click(within(ritual).getByText('Ритуал призыва'));
  expect(within(ritual).getByText(/Полный состав неизвестен/)).toBeTruthy();
  expect(within(ritual).getByText(/над водой/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /изменить|сохранить|редактировать/i })).toBeFalsy();
});
