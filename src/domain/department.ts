import type { Department } from './contracts';

export function normalizeDepartment(value: unknown): Department | null {
  return value === 'bar' || value === 'בר' ? 'bar' : value === 'kitchen' || value === 'מטבח' ? 'kitchen' : null;
}
