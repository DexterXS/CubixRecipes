import { apiPath } from '../../config/runtime';

export type SavePreset = { id: string; name: string; filename: string; emoji: string };
export type SavePresets = { presets: SavePreset[]; defaultId: string | null; revision: number };
export const emptySavePresets: SavePresets = { presets: [], defaultId: null, revision: 0 };

export function validateCloudRecipeFilename(value: string): { filename: string | null; error: string | null } {
  const trimmed = value.trim();
  if (!trimmed) return { filename: null, error: 'Введите имя .zs файла.' };
  if (/[\\/]/.test(trimmed) || trimmed.includes('..')) return { filename: null, error: 'Имя файла должно быть без папок и переходов ..' };
  if (/[<>:"|?*\x00-\x1F]/.test(trimmed)) return { filename: null, error: 'В имени есть недопустимые символы.' };
  const filename = trimmed.toLowerCase().endsWith('.zs') ? trimmed : `${trimmed}.zs`;
  if (filename.toLowerCase() === '.zs' || new TextEncoder().encode(filename).length > 180 || filename.startsWith('.') || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(filename)) return { filename: null, error: 'Введите корректное имя .zs файла (до 180 байт, без зарезервированных имён).' };
  return { filename, error: null };
}

// Use the output registry namespace, not the source file or output item name.
export function modRecipeFilename(outputRaw: string): string {
  const namespace = outputRaw.trim().match(/^<([a-zA-Z0-9_|.-]+):[^>]+>/)?.[1];
  const name = namespace?.replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/^\.+/, '');
  return validateCloudRecipeFilename(name || 'recipes').filename ?? 'recipes.zs';
}

export function defaultPresetFilename(value: SavePresets, outputRaw: string): string {
  return value.presets.find(p => p.id === value.defaultId)?.filename ?? modRecipeFilename(outputRaw);
}

export async function requestSavePresets(serverId: string, value?: SavePresets, signal?: AbortSignal): Promise<SavePresets> {
  const response = await fetch(apiPath('/recipe-save-presets'), {
    credentials: 'include', signal,
    method: value ? 'PUT' : 'GET',
    headers: { 'X-Server-Id': serverId, ...(value ? { 'Content-Type': 'application/json' } : {}) },
    ...(value ? { body: JSON.stringify(value) } : {})
  });
  if (!response.ok) {
    if (response.status === 409) throw new Error('Шаблоны изменены в другой вкладке. Обновите список.');
    throw new Error(`Не удалось ${value ? 'сохранить' : 'загрузить'} шаблоны (HTTP ${response.status}).`);
  }
  return response.json();
}
