import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material';
import ArrowBack from '@mui/icons-material/ArrowBack';
import Add from '@mui/icons-material/Add';
import { ShiftFilm } from '../components/ui/ShiftFilm';
import { ShiftHeader } from '../components/ui/ShiftBrand';
import { AccessibilityMenu } from '../features/appearance/AccessibilityMenu';
import './demo.css';
import { InventoryItemCard } from '../components/inventory/InventoryItemCard';
import { ItemActionModal, type ItemActionConfirm } from '../components/ui/ItemActionModal';
import { displayStatus, formatDateTime, formatQuantity, relativeExpiry, STATUS_LABEL } from '../features/presentation/inventoryDisplay';
import { parseAmount } from '../features/inventory/openItem';
import { add, products, resolve, snapshot, start, stages, type Role } from './scenario';

function OpeningLabel() {
  const { pending, now, stage } = snapshot(start('staff'));
  const item = pending[0];
  if (!item) return null;
  const expiry = item.expiryTime.toMillis();
  return <section className="batch-label" aria-label="תווית פתיחה לדוגמה">
    <div className="batch-line batch-band">
      <span>בר · תווית פתיחה</span>
      <span>בדיקת <bdi dir="ltr">{stage.time}</bdi></span>
    </div>
    <div className="batch-line batch-name">
      <h2>{item.name}</h2>
      <span>{formatQuantity(item.ml, 'ml')}</span>
    </div>
    <dl>
      <div><dt>נפתח</dt><dd dir="ltr">{formatDateTime(item.opened)}</dd></div>
      <div><dt>תוקף</dt><dd dir="ltr">{formatDateTime(expiry)}</dd></div>
    </dl>
    <div className="batch-line batch-expiry">
      <strong>{STATUS_LABEL[displayStatus(item, now)]}</strong>
      <span>{relativeExpiry(expiry, now)}</span>
    </div>
  </section>;
}

export function Demo() {
  const [role, choose] = useState<Role | null>(null);
  return <main dir="rtl" className="shift-frame demo-frame">
    <ShiftHeader>
      <div className="demo-tools">
        {role ? <Button onClick={() => choose(null)}>איפוס הדמו</Button> : <span>משמרת לדוגמה</span>}
        <AccessibilityMenu />
      </div>
    </ShiftHeader>
    {role ? <Shift role={role} /> : <div className="demo-cover shift-intro">
      <div>
        <h1>מה נשאר פתוח בסוף המשמרת?</h1>
        <p>רשמו כמה מיץ לימון נזרק בסגירה. בבוקר המנהל יראה מה עדיין מחכה לטיפול.</p>
      </div>
      <OpeningLabel />
      <div className="demo-choices">
        <Button variant="contained" onClick={() => choose('staff')}>כניסה כעובד · משמרת ערב <ArrowBack /></Button>
        <Button variant="outlined" onClick={() => choose('manager')}>כניסה כמנהל · סיכום בוקר <ArrowBack /></Button>
        <ShiftFilm />
      </div>
    </div>}
    <small className="shift-note">נתוני הדגמה בלבד · לא נשלחות התראות אמיתיות</small>
  </main>;
}

function Shift({ role }: { role: Role }) {
  const [state, update] = useState(() => start(role));
  const [dialog, show] = useState<number | 'add' | null>(null);
  const [product, pick] = useState(0);
  const [amount, edit] = useState('250');
  const [notice, announce] = useState('');
  const { now, stage, morning, open, pending, discarded, overnight, carried } = snapshot(state);
  const heading = useRef<HTMLHeadingElement>(null);
  const stock = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [state.step]);
  useEffect(() => {
    if (notice && dialog === null) stock.current?.focus();
  }, [notice, dialog]);
  const selected = open.find(item => item.id === dialog);
  const valid = !!parseAmount(amount, 'ml');
  function advance(step: number) {
    update({ ...state, step });
    announce('');
  }
  function close({ action, reason, discardedAmount }: ItemActionConfirm) {
    if (!selected) return;
    if (action === 'discarded') {
      if (!reason || discardedAmount === undefined) return;
      update(resolve(state, selected.id, { action, reason, discardedAmount }));
      announce(selected.name + ' · נזרקו ' + discardedAmount + ' מ״ל');
    } else {
      update(resolve(state, selected.id, { action }));
      announce(selected.name + ' סומן כנגמר');
    }
    show(null);
  }
  const total = discarded.reduce((sum, item) => sum + (item.discardedMl ?? 0), 0);
  const next = stages[state.step + 1];
  return <>
    <div className="demo-shift">
      <section className="demo-summary">
        <div className="demo-title">
          <h1 ref={heading} tabIndex={-1}>{morning ? 'סיכום בוקר למנהל' : 'משמרת ערב'}</h1>
          <time dateTime={stage.at} dir="ltr">{stage.time}</time>
        </div>
        <p className="demo-pending" role="status" data-urgent={!!pending.length}>
          {pending.length ? 'פג תוקף · ' + pending.length + ' לטיפול' : 'אין חריגות פתוחות'}
        </p>
        {!pending.length && <p>אין צורך בהתראה בשעה הזו.</p>}
        {morning ? <>
          {!!carried.length && <p>מהמשמרת הקודמת · {carried.map(item => item.name).join(' · ')}</p>}
          {!!overnight.length && <p>פג תוקף בלילה · {overnight.map(item => item.name).join(' · ')}</p>}
          <p className="demo-waste">נזרקו במשמרת {total} מ״ל</p>
        </> : !!pending.length && <p>{pending.some(item => item.id === 1)
          ? 'בחרו ״נגמר / נזרק״ ליד מיץ הלימון ורשמו כמה נזרק.'
          : 'רק פריטים שעדיין ממתינים לטיפול יעברו לסיכום הבוקר.'}</p>}
      </section>
      <section className="demo-list" aria-labelledby="stock-title">
        <div className="demo-list-head">
          <h2 id="stock-title" ref={stock} tabIndex={-1}>מלאי הבר <span>({open.length})</span></h2>
          <Button variant="contained" startIcon={<Add />} onClick={() => { edit('250'); pick(0); show('add'); }}>פתיחת פריט</Button>
        </div>
        {notice && <Alert severity="success" sx={{ '& .MuiAlert-icon': { ml: 1, mr: 0 } }}>{notice}</Alert>}
        {!open.length && <p>אין פריטים פתוחים בבר.</p>}
        {open.map(item => <InventoryItemCard key={item.id} name={item.name}
          quantity={formatQuantity(item.ml, 'ml')} status={displayStatus(item, now)}
          expiryRelative={relativeExpiry(item.expiryTime.toMillis(), now)}
          expiry={formatDateTime(item.expiryTime.toMillis())} opened={formatDateTime(item.opened)}
          onAction={() => show(item.id)} />)}
      </section>
      {!morning && <nav aria-label="המשך ההדגמה" className="demo-steps">
        {state.step < stages.length - 2 && <Button onClick={() => advance(state.step + 1)}>
          לבדיקה הבאה · {next.time}
        </Button>}
        <Button variant="outlined" onClick={() => advance(stages.length - 1)}>
          מעבר לסיכום המנהל · 08:00 <ArrowBack fontSize="small" />
        </Button>
      </nav>}
    </div>
    {selected && <ItemActionModal key={selected.id} open onClose={() => show(null)} onConfirm={close}
      itemName={selected.name} itemAmount={selected.ml} itemType="ml"
      expiredSince={displayStatus(selected, now) === 'expired'
        ? relativeExpiry(selected.expiryTime.toMillis(), now) : undefined} />}
    <Dialog dir="rtl" open={dialog === 'add'} onClose={() => show(null)} fullWidth maxWidth="xs" aria-labelledby="demo-title">
      <DialogTitle id="demo-title">פתיחת פריט</DialogTitle>
      <DialogContent>
          <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
            <TextField select label="מוצר" value={product} onChange={e => pick(Number(e.target.value))}>
              {products.map((p, i) => <MenuItem key={p.name} value={i}>{p.name}</MenuItem>)}
            </TextField>
            <TextField label="כמות במ״ל" value={amount} onChange={e => edit(e.target.value)}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }} error={!valid}
              helperText={valid ? 'ימי שימוש כולל יום הפתיחה: ' + products[product].days : 'הזן מספר שלם בין 1 למיליון'} />
          </Box>
      </DialogContent>
      <DialogActions sx={{ gap: 1, p: 2 }}>
        <Button onClick={() => show(null)}>ביטול</Button>
        <Button disabled={!valid} variant="contained" onClick={() => {
          update(add(state, product, amount));
          announce('נוסף למלאי · ' + products[product].name);
          show(null);
        }}>הוסף למלאי</Button>
      </DialogActions>
    </Dialog>
  </>;
}
