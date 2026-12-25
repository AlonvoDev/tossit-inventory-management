import { useEffect, useState } from 'react';
import { Box, IconButton, MenuItem, TextField, Typography } from '@mui/material';
import { Add, Remove } from '@mui/icons-material';
import type { ItemUnit } from '../../domain/contracts';
import { integerUnitLabel, quantityStep } from '../../features/kits/kitModel';

import { parseKitQuantity } from '../../features/kits/quantity';

export default function KitQuantity({ value, unit, label, onChange, disabled = false, max }: { value: number; unit: ItemUnit; label: string; onChange(value: number): void; disabled?: boolean; max?: number }) {
  const [weightUnit, setWeightUnit] = useState<'g' | 'kg'>('g');
  const format = (n: number) => String(unit === 'kg' && weightUnit === 'kg' ? n / 1000 : n);
  const [raw, setRaw] = useState(() => String(value));
  useEffect(() => {
    if (Number.isFinite(value)) setRaw(previous => parseKitQuantity(previous, unit, weightUnit) === value ? previous : String(unit === 'kg' && weightUnit === 'kg' ? value / 1000 : value));
  }, [value, unit, weightUnit]);
  const set = (n: number) => { setRaw(format(n)); onChange(n); };
  const step = quantityStep(unit);
  const invalid = !Number.isSafeInteger(value) || (max !== undefined && value > max);
  return <Box>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
      <IconButton aria-label={`הפחת כמות ${label}`} disabled={disabled || !Number.isFinite(value) || value <= 1} onClick={() => set(Math.max(1, value - step))} sx={{ width: 44, height: 44 }}><Remove /></IconButton>
      <TextField size="small" label={`כמות ${label}`} value={raw} disabled={disabled} error={invalid} onChange={event => { setRaw(event.target.value); onChange(parseKitQuantity(event.target.value, unit, weightUnit)); }} inputProps={{ inputMode: unit === 'kg' && weightUnit === 'kg' ? 'decimal' : 'numeric', style: { direction: 'ltr' } }} sx={{ width: 92, '& .MuiInputBase-root': { minHeight: 44 } }} />
      <IconButton aria-label={`הוסף כמות ${label}`} disabled={disabled || !Number.isFinite(value) || value + step > (max ?? (unit === 'units' ? 10000 : 1000000))} onClick={() => set(value + step)} sx={{ width: 44, height: 44 }}><Add /></IconButton>
      {unit === 'kg' ? <TextField select size="small" value={weightUnit} disabled={disabled} onChange={event => { const next = event.target.value as 'g' | 'kg'; setWeightUnit(next); if (Number.isFinite(value)) setRaw(String(next === 'kg' ? value / 1000 : value)); }} SelectProps={{ inputProps: { 'aria-label': `יחידת משקל ${label}` } }} sx={{ width: 82, '& .MuiInputBase-root': { minHeight: 44 } }}><MenuItem value="g">גרם</MenuItem><MenuItem value="kg">ק״ג</MenuItem></TextField> : <Typography variant="body2">{integerUnitLabel(unit)}</Typography>}
    </Box>
    {invalid && <Typography color="error" variant="caption">יש להזין כמות חיובית{max !== undefined ? ` עד ${unit === 'kg' && weightUnit === 'kg' ? max / 1000 : max}` : ''}</Typography>}
  </Box>;
}
