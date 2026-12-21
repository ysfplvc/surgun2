import { tr, type TextKey } from './tr';

const dictionary: Record<string, string> = tr;

/**
 * Metin anahtarını çevirir. {ad} biçimindeki yer tutucular `params` ile doldurulur.
 *   t('hud.year', { year: 3 })  →  "Yıl 3"
 * Anahtar bilinmiyorsa anahtarın kendisi döner (eksik metin kolayca fark edilsin).
 * Parametre değeri de bir metin anahtarıysa (ör. 'building.house') o da çevrilir.
 */
export function t(key: TextKey | string, params?: Record<string, string | number>): string {
  const template = dictionary[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in params)) return match;
    const value = params[name]!;
    return typeof value === 'string' && value in dictionary ? dictionary[value]! : String(value);
  });
}

export type { TextKey };
