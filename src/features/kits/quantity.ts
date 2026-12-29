import type { ItemUnit } from '../../domain/contracts';

export function parseKitQuantity(raw: string, unit: ItemUnit, weightUnit: 'g' | 'kg'): number {
  const text = raw.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{0,3})?|\.\d{1,3})$/.test(text)) return NaN;
  const number = Number(text);
  const value = unit === 'kg' && weightUnit === 'kg' ? Math.round(number * 1000) : number;
  return Number.isSafeInteger(value) && value > 0 && value <= (unit === 'units' ? 10000 : 1000000) ? value : NaN;
}
