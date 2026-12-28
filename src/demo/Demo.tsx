import { useState } from 'react';
import { Alert, Box, Button, Container, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { InventoryItemCard } from '../components/inventory/InventoryItemCard';
import { displayStatus } from '../features/presentation/inventoryDisplay';
import { parseAmount } from '../features/inventory/openItem';
import { add, products, resolve, snapshot, start, stages, type Role } from './scenario';

const stamp = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function Demo() {
  const [role, choose] = useState<Role | null>(null);
  return <Container maxWidth="sm" sx={{ py: 3, '& button': { minHeight: 46 } }}>
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography component="b" variant="h5" color="primary" fontWeight={800}>TossIt</Typography>
        {role && <Button onClick={() => choose(null)}>איפוס הדמו</Button>}
      </Stack>
      <Typography variant="body2" color="text.secondary">הדגמה · נתונים מדומים · ללא שליחת התראות אמיתיות</Typography>
      {role ? <Shift role={role} /> : <>
        <Typography component="h1" variant="h4" fontWeight={700}>מה נשאר פתוח בסוף המשמרת?</Typography>
        <Typography>שני מוצרים בבר פגו. סמנו את מיץ הלימון כנזרק ועברו לבוקר כדי לראות איזו חריגה נשארה למנהל.</Typography>
        <Button variant="contained" onClick={() => choose('staff')}>כניסה כעובד · משמרת ערב</Button>
        <Button variant="outlined" onClick={() => choose('manager')}>כניסה כמנהל · סיכום בוקר</Button>
      </>}
    </Stack>
  </Container>;
}

function Shift({ role }: { role: Role }) {
  const [state, update] = useState(() => start(role));
  const [dialog, show] = useState<number | 'add' | null>(null);
  const [product, pick] = useState(0);
  const [amount, edit] = useState('250');
  const [notice, announce] = useState('');
  const { now, stage, morning, open, pending, discarded, overnight, carried } = snapshot(state);
  const selected = open.find(item => item.id === dialog);
  const valid = !!parseAmount(amount, 'ml');
  function advance(step: number) {
    update({ ...state, step });
    announce('');
  }
  function close(reason: 'finished' | 'discarded') {
    if (!selected) return;
    update(resolve(state, selected.id, reason));
    announce(selected.name + (reason === 'finished' ? ' סומן כנגמר' : ' סומן כנזרק'));
    show(null);
  }
  return <>
    <Typography component="h1" variant="h5" fontWeight={700}>
      {morning ? 'סיכום בוקר למנהל' : 'משמרת ערב · בר'} · {stage.time}
    </Typography>
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack spacing={1.5}>
        <Typography role="status" fontWeight={700}>
          {pending.length ? 'פריטים שפג תוקפם וממתינים לטיפול: ' + pending.length : 'אין חריגות פתוחות'}
        </Typography>
        {!pending.length && <Typography variant="body2">אין צורך בהתראה בשעה הזו.</Typography>}
        {!!carried.length && <Typography variant="body2">
          {morning && 'נותרו מהערב · '}{carried.map(item => item.name).join(' · ')}
        </Typography>}
        {!!overnight.length && <Typography variant="body2">
          פג תוקפם בלילה · {overnight.map(item => item.name).join(' · ')}
        </Typography>}
        {morning ? <Typography>נזרקו במשמרת {discarded.reduce((sum, item) => sum + item.ml, 0)} מ״ל</Typography> :
          <Stack spacing={1}>
            <Typography variant="body2">בכל בדיקה יוצגו רק מוצרים שפג תוקפם ועדיין מחכים לטיפול.</Typography>
            {state.step < stages.length - 2 && <Button variant="outlined" onClick={() => advance(state.step + 1)}>
              לבדיקה הבאה · {stages[state.step + 1].time}
            </Button>}
            <Button variant="contained" onClick={() => advance(stages.length - 1)}>מעבר לסיכום המנהל · 08:00</Button>
          </Stack>}
      </Stack>
    </Paper>
    {notice && <Alert severity="success">{notice}</Alert>}
    <Stack direction="row" alignItems="center" justifyContent="space-between">
      <Typography variant="h6" component="h2">מלאי הבר ({open.length})</Typography>
      <Button variant="outlined" onClick={() => { edit('250'); pick(0); show('add'); }}>＋ פתיחת פריט</Button>
    </Stack>
    {open.map(item => <InventoryItemCard key={item.id} name={item.name}
      quantity={item.ml + ' מ״ל'} status={displayStatus(item, now)}
      expiry={stamp.format(item.expiryTime.toMillis())} opened={stamp.format(item.opened)}
      onAction={() => show(item.id)} />)}
    <Dialog dir="rtl" open={dialog !== null} onClose={() => show(null)} fullWidth maxWidth="xs" aria-labelledby="demo-title">
      <DialogTitle id="demo-title">{selected?.name ?? 'פתיחת פריט'}</DialogTitle>
      <DialogContent>
        {selected ? <Stack spacing={1}>
          {pending.some(item => item.id === selected.id) &&
            <Alert severity="warning">פג תוקף · {stamp.format(selected.expiryTime.toMillis())}</Alert>}
          <Typography>מה קרה ל־{selected.ml} מ״ל?</Typography>
        </Stack> :
          <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
            <TextField select label="מוצר" value={product} onChange={e => pick(Number(e.target.value))}>
              {products.map((p, i) => <MenuItem key={p.name} value={i}>{p.name}</MenuItem>)}
            </TextField>
            <TextField label="כמות במ״ל" value={amount} onChange={e => edit(e.target.value)}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }} error={!valid}
              helperText={valid ? 'ימי שימוש כולל יום הפתיחה: ' + products[product].days : 'הזן מספר שלם בין 1 למיליון'} />
          </Box>}
      </DialogContent>
      <DialogActions sx={{ gap: 1, p: 2 }}>
        <Button onClick={() => show(null)}>ביטול</Button>
        {selected ? <>
          <Button onClick={() => close('finished')}>נגמר</Button>
          <Button color="error" variant="contained" onClick={() => close('discarded')}>נזרק</Button>
        </> : <Button disabled={!valid} variant="contained" onClick={() => {
          update(add(state, product, amount));
          announce('נוסף למלאי · ' + products[product].name);
          show(null);
        }}>הוסף למלאי</Button>}
      </DialogActions>
    </Dialog>
  </>;
}
