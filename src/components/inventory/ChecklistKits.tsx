import { useEffect, useMemo, useRef, useState } from 'react';
import { Add, Remove } from '@mui/icons-material';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../offline/OfflineProvider';
import { getBusinessProducts } from '../../api/productsAPI';
import { getInventoryKits, saveInventoryKit } from '../../api/inventoryKitsAPI';
import { getBusinessItems, type Item } from '../../api/firestoreAPI';
import { closeInventoryItem, isDatePolicyPersistenceEnabled, openInventoryItem, retrySyncOperation } from '../../api/inventoryOperations';
import { offlineStore } from '../../offline/storage';
import { getOfflineActor } from '../../offline/runtime';
import { calculateDateExpiry } from '../../domain/datePolicy';
import type { Department, ItemUnit } from '../../domain/contracts';
import type { Product } from '../../types/Product';
import { departmentLabel } from '../../app/access';
import { formatQuantity } from '../../features/presentation/inventoryDisplay';
import { formatCalendarDate } from '../../features/presentation/staffLabelDraft';
import { errorMessage } from '../../features/common/errorMessage';
import { createKitRunner, runCacheKey, type RowResult } from '../../features/kits/runKit';
import { defaultQuantity, discardRow, parseKitRun, expiredForDepartment, openingRow, toIntegerQuantity, validIntegerQuantity, type InventoryKit, type KitRun } from '../../features/kits/kitModel';
import KitQuantity from './KitQuantity';

interface DraftRow { id: string; label: string; unit: ItemUnit; selected: boolean; quantity: number; days: number; product?: Product; item?: Item; unavailable?: boolean }
const runner = createKitRunner({ store: offlineStore, actor: getOfflineActor, open: openInventoryItem, close: closeInventoryItem, retry: retrySyncOperation });
const rowStyle = { py: 1.5, borderBottom: 1, borderColor: 'divider' };
const dateEnabled = isDatePolicyPersistenceEnabled;

function KitDialog({ department, kind, onClose }: { department: Department; kind: 'open' | 'close'; onClose(): void }) {
  const { profile, isOffline } = useAuth();
  const { operations } = useOffline();
  const [products, setProducts] = useState<Product[]>([]);
  const [kits, setKits] = useState<InventoryKit[]>([]);
  const [chosen, setChosen] = useState('');
  const [draft, setDraft] = useState<DraftRow[]>([]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('קיט פתיחת בוקר');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [run, setRun] = useState<KitRun | null>(null);
  const [results, setResults] = useState<Record<string, RowResult>>({});
  const [now, setNow] = useState(Date.now);
  const canEdit = !!profile && ['admin', 'manager'].includes(profile.role);
  const offShift = profile?.role === 'staff' && !profile.isOnShift;
  const selected = draft.filter(row => row.selected);
  const blocked = busy || loading || offShift || ((run?.kind ?? kind) === 'open' && !dateEnabled());
  const orderedDraft = kind === 'close' ? [...draft].sort((a, b) => ['units', 'kg', 'ml'].indexOf(a.unit) - ['units', 'kg', 'ml'].indexOf(b.unit)) : draft;
  const selectedKit = kits.find(kit => kit.id === chosen);
  const scope = profile ? { uid: profile.uid, businessId: profile.businessId } : null;
  const populate = (kit: InventoryKit | undefined, catalog: Product[], edit: boolean) => {
    setName(kit?.name ?? 'קיט פתיחת בוקר');
    const selectedRows = new Map(kit?.entries.map(entry => [entry.productId, entry]));
    const catalogRows: DraftRow[] = catalog.filter(p => edit || selectedRows.has(p.id)).map(product => {
      const entry = selectedRows.get(product.id);
      return { id: product.id, label: product.name, unit: product.type, selected: !!entry, quantity: entry?.quantity ?? defaultQuantity(product.type), days: entry?.usageDays ?? product.shelfLifeDays, product };
    });
    // Missing products stay visible and block submission; never silently drop a template row.
    for (const entry of kit?.entries ?? []) if (!catalog.some(p => p.id === entry.productId)) catalogRows.push({ id: entry.productId, label: 'מוצר שאינו זמין בקטלוג', unit: 'units', quantity: entry.quantity, days: entry.usageDays, selected: true, unavailable: true });
    setDraft(catalogRows);
  };
  useEffect(() => {
    if (!profile) return;
    let disposed = false;
    const load = async () => {
      try {
        const saved = await offlineStore.getCache<KitRun>(profile, runCacheKey(department));
        if (disposed) return;
        if (saved && saved.uid === profile.uid && saved.businessId === profile.businessId && saved.department === department) { setRun(parseKitRun(saved)); return; }
        if (kind === 'open') {
          const [catalog, templates] = await Promise.all([getBusinessProducts(profile.businessId), getInventoryKits(profile.businessId)]);
          if (disposed) return;
          const scopedProducts = catalog.filter(p => p.area === department);
          const scopedKits = templates.filter(k => k.area === department);
          setProducts(scopedProducts); setKits(scopedKits);
          if (scopedKits[0]) { setChosen(scopedKits[0].id); populate(scopedKits[0], scopedProducts, false); }
        } else {
          const items = expiredForDepartment(await getBusinessItems(profile.businessId), department, Date.now());
          if (disposed) return;
          setDraft(items.slice(0, 50).map(item => ({ id: item.id!, label: item.productName, unit: item.type, selected: true, quantity: toIntegerQuantity(item.amount, item.type), days: 1, item })));
          if (items.length > 50) setNotice('מוצגים 50 פריטים ראשונים. את השאר ניתן לטפל ברשימה הבאה.');
        }
      } catch (err) { if (!disposed) setError(errorMessage(err, 'טעינת הקיט נכשלה. יש להתחבר ולנסות שוב.')); }
      finally { if (!disposed) setLoading(false); }
    };
    void load();
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => { disposed = true; clearInterval(timer); };
    // The launcher keys this dialog by account/business/department. Read once; edits keep their draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const change = (id: string, patch: Partial<DraftRow>) => setDraft(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));
  const valid = (row: DraftRow) => !row.unavailable && validIntegerQuantity(row.quantity, row.unit) && (kind === 'close' ? !!row.item && row.quantity / (row.unit === 'kg' ? 1000 : 1) <= row.item.amount : !!row.product && Number.isInteger(row.days) && row.days >= 1 && row.days <= row.product.shelfLifeDays);
  const choose = (id: string) => { setChosen(id); setEditing(false); populate(kits.find(k => k.id === id), products, false); setError(null); };
  const save = async () => {
    if (busyRef.current || !profile || isOffline || !canEdit) return;
    if (!name.trim() || name.trim().length > 80 || !selected.length || selected.length > 50 || selected.some(row => !valid(row))) { setError('יש לבחור עד 50 מוצרים ולבדוק את השם, הכמויות והתוקף'); return; }
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const saved = await saveInventoryKit({ id: selectedKit?.id ?? '', name, area: department, businessId: profile.businessId, revision: selectedKit?.revision ?? 0, entries: selected.map(row => ({ productId: row.id, quantity: row.quantity, usageDays: row.days })) });
      setKits(prev => [...prev.filter(kit => kit.id !== saved.id), saved]); setChosen(saved.id); setEditing(false); populate(saved, products, false); setNotice('הקיט נשמר. עדיין לא נפתחו מוצרים.');
    } catch (err) { setError(errorMessage(err, 'שמירת הקיט נכשלה. ייתכן שנערך במכשיר אחר; סגור וטען מחדש.')); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const execute = async () => {
    if (busyRef.current || blocked || !scope) return;
    setError(null);
    if (!run && (!selected.length || selected.some(row => !valid(row)))) { setError('יש לבחור מוצרים ולבדוק את הכמות והתוקף של השורות המסומנות'); return; }
    busyRef.current = true; setBusy(true);
    try {
      let frozen = run;
      if (!frozen) {
        const openedAtMs = Date.now();
        frozen = { version: 1, ...scope, department, kind, rows: selected.map(row => kind === 'open' ? openingRow(row.product!, row.quantity, row.days, openedAtMs, crypto.randomUUID()) : discardRow(row.item!, row.quantity, crypto.randomUUID())) };
        await runner.save(frozen); // Failure to persist stops all inventory writes.
        setRun(frozen);
      }
      await runner.execute(frozen, result => setResults(prev => ({ ...prev, [result.operationId]: result })));
    } catch (err) { setError(errorMessage(err, 'לא ניתן לבצע את הקיט. הרשימה נשמרה אם החלה; נסה שוב.')); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const status = (id: string) => operations.find(op => op.operationId === id) ?? results[id];
  const finish = async () => {
    if (busyRef.current || !scope || !run) return;
    if (run.rows.some(row => !['pending', 'synced'].includes(status(row.command.input.operationId)?.state ?? '')) && !window.confirm('יש פעולות שלא בוצעו או שנכשלו. לסיים את הרשימה? פעולות שכבר ממתינות לשליחה נשארות בתור.')) return;
    busyRef.current = true; setBusy(true);
    try { await offlineStore.putCache(scope, runCacheKey(department), null); onClose(); }
    catch { setError('סיום הרשימה לא נשמר. נסה שוב.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const resultText = (id: string) => {
    const result = status(id);
    return result?.state === 'synced' ? 'נשמר בשרת' : result?.state === 'pending' ? 'נשמר במכשיר וממתין לשליחה' : result?.state === 'failed' ? `נכשל — ${errorMessage({ code: result.errorCode }, 'ניתן לנסות שוב; הפרטים לא ישתנו')}` : 'טרם נשלח';
  };
  return <Dialog open fullWidth maxWidth="md" onClose={() => { if (!busyRef.current) onClose(); }} aria-labelledby="kit-title" PaperProps={{ sx: { m: { xs: 1, sm: 3 }, width: '100%', maxHeight: 'calc(100dvh - 16px)' } }}>
    <DialogTitle id="kit-title">{run ? 'תוצאות רשימת העבודה' : kind === 'open' ? 'פתיחה בצ׳ק ליסט' : 'קיט זריקות יומי'} · {departmentLabel(department)}</DialogTitle>
    <DialogContent dividers sx={{ px: { xs: 1.5, sm: 3 } }}>
      {loading && <Typography role="status">טוען רשימה...</Typography>}
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="info">{notice}</Alert>}
      {offShift && <Alert severity="warning">יש להתחיל משמרת כדי לבצע פעולות מלאי</Alert>}
      {isOffline && <Alert severity="info">הפעולות יישמרו במכשיר וימתינו לשליחה. עריכת תבניות דורשת חיבור.</Alert>}
      {kind === 'open' && !dateEnabled() && !run && <Alert severity="info">קיטים עם תוקף יומי עדיין אינם מופעלים בסביבה הזו.</Alert>}
      {run ? <>
        <Typography variant="body2" sx={{ mb: 1 }}>לכל שורה תוצאה נפרדת. ניסיון חוזר משתמש באותה פעולה ואינו פותח עותק נוסף.</Typography>
        {run.rows.map(row => <Box key={row.command.input.operationId} sx={rowStyle}><Typography fontWeight={700}>{row.label}</Typography><Typography variant="body2">{formatQuantity(row.command.kind === 'open' ? row.command.input.amount : row.command.input.discardedAmount!, row.unit)}</Typography><Typography role="status" variant="body2">{resultText(row.command.input.operationId)}</Typography></Box>)}
      </> : !loading && <>
        {kind === 'open' && <>
          <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ my: 1 }}>
            {kits.length > 0 && <TextField select size="small" label="קיט" value={chosen} disabled={busy || editing} onChange={event => choose(event.target.value)} sx={{ minWidth: 140, flex: 1, '& .MuiInputBase-root': { minHeight: 44 } }}><MenuItem value="">בחירת קיט</MenuItem>{kits.map(kit => <MenuItem key={kit.id} value={kit.id}>{kit.name}</MenuItem>)}</TextField>}
            {canEdit && <Button disabled={busy || isOffline} onClick={() => { setChosen(''); setEditing(true); populate(undefined, products, true); }}>הרכבת קיט</Button>}
            {canEdit && selectedKit && <Button disabled={busy || isOffline} onClick={() => { setEditing(true); populate(selectedKit, products, true); }}>עריכת קיט</Button>}
          </Stack>
          {editing && <TextField label="שם הקיט" value={name} disabled={busy} onChange={event => setName(event.target.value)} fullWidth inputProps={{ maxLength: 80 }} sx={{ my: 1 }} />}
          <Typography variant="body2" sx={{ my: 1 }}>יום הפתיחה הוא יום 1: ‎+2 = היום ומחר. אפשר לקצר עד לתוקף הקטלוג; הארכה נעשית בעריכת המוצר.</Typography>
          {!draft.length && <Typography sx={{ py: 2 }}>אין קיט לבחירה במחלקה הזו.{canEdit ? ' לחץ על הרכבת קיט ובחר מוצרים מהקטלוג.' : 'מנהל יכול להרכיב קיט מהקטלוג.'}</Typography>}
        </>}
        {kind === 'close' && <Alert severity="warning">מסומנים רק פריטים שפג תוקפם. אישור יסגור כל אצווה שנבחרה; הכמות מתעדת את החלק שנזרק, והיתרה לא תישאר כאצווה פתוחה.</Alert>}
        {!!draft.length && <Button disabled={busy} onClick={() => setDraft(rows => rows.map(row => ({ ...row, selected: !rows.every(r => r.selected) })))}>{draft.every(row => row.selected) ? 'נקה סימון' : 'סמן הכל'}</Button>}
        {kind === 'close' && !draft.length && <Typography sx={{ py: 2 }}>אין פריטים שפג תוקפם במחלקה הזו</Typography>}
        {orderedDraft.map((row, index) => {
          let expiry = '';
          if (row.product && Number.isInteger(row.days) && row.days >= 1 && row.days <= row.product.shelfLifeDays) {
            try { expiry = formatCalendarDate(calculateDateExpiry(now, row.product.shelfLifeDays, { version: 2, usageDays: row.days }).lastUsableDate); } catch { expiry = 'תאריך מחוץ לטווח'; }
          }
          const pending = !!row.item && operations.some(op => op.itemId === row.item!.id && op.state !== 'synced');
          return <Box key={`${chosen}:${editing}:${row.id}`} sx={rowStyle}>
            {kind === 'close' && (index === 0 || orderedDraft[index - 1].unit !== row.unit) && <Typography component="h3" fontSize="1rem" fontWeight={700} sx={{ mb: 1 }}>{row.unit === 'kg' ? 'משקל' : row.unit === 'ml' ? 'נפח במ״ל' : 'כמות ביחידות'}</Typography>}
            <FormControlLabel control={<Checkbox checked={row.selected} disabled={busy || pending} onChange={event => change(row.id, { selected: event.target.checked })} sx={{ minWidth: 44, minHeight: 44 }} />} label={<Typography fontWeight={700}>{row.label}</Typography>} />
            {row.unavailable ? <Typography color="error">יש לעדכן את הקיט או להסיר את הסימון</Typography> : <>
              {pending && <Typography color="warning.main">קיימת פעולה ממתינה או שנכשלה עבור הפריט; יש לטפל בה בסטטוס הסנכרון.</Typography>}
              <KitQuantity label={row.label} value={row.quantity} unit={row.unit} disabled={busy || !row.selected || pending} onChange={quantity => change(row.id, { quantity })} max={row.item ? row.item.amount * (row.unit === 'kg' ? 1000 : 1) : undefined} />
              {kind === 'open' && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1, flexWrap: 'wrap' }}>
                <Typography variant="body2">ימי שימוש</Typography>
                <IconButton aria-label={`הפחת יום ${row.label}`} disabled={busy || !row.selected || row.days <= 1} onClick={() => change(row.id, { days: row.days - 1 })} sx={{ width: 44, height: 44 }}><Remove /></IconButton>
                <Typography dir="ltr" sx={{ minWidth: 30, textAlign: 'center' }}>+{row.days}</Typography>
                <IconButton aria-label={`הוסף יום ${row.label}`} disabled={busy || !row.selected || row.days >= (row.product?.shelfLifeDays ?? 1)} onClick={() => change(row.id, { days: row.days + 1 })} sx={{ width: 44, height: 44 }}><Add /></IconButton>
                <Typography variant="body2" color={row.product && row.days > row.product.shelfLifeDays ? 'error' : 'text.secondary'}>{expiry ? `לשימוש עד סוף ${expiry}` : 'יש לבדוק את תוקף הקטלוג'}</Typography>
              </Box>}
            </>}
          </Box>;
        })}
      </>}
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap', gap: 0.5, '& .MuiButton-root': { minHeight: 44 } }}>
      <Button disabled={busy} onClick={onClose}>סגירה</Button>
      {run && <Button disabled={busy} onClick={() => void finish()}>סיום הרשימה</Button>}
      {editing ? <Button variant="contained" disabled={busy || isOffline || offShift || !selected.length} onClick={() => void save()}>שמור קיט</Button> : <Button variant="contained" disabled={blocked || (!run && (!selected.length || selected.some(row => !valid(row)) || selected.some(row => row.item && operations.some(op => op.itemId === row.item!.id && op.state !== 'synced'))))} onClick={() => void execute()}>{busy ? 'מבצע...' : run ? 'המשך / נסה שוב' : kind === 'open' ? `פתח ${selected.length} מוצרים` : `אשר זריקה של ${selected.length} אצוות`}</Button>}
    </DialogActions>
  </Dialog>;
}

export default function ChecklistKits({ department }: { department: Department }) {
  const { profile } = useAuth();
  const [kind, setKind] = useState<'open' | 'close' | null>(null);
  const allowed = profile && (profile.role === 'admin' || profile.department === department);
  const key = useMemo(() => JSON.stringify([profile?.uid, profile?.businessId, profile?.role, profile?.department, department, kind]), [profile?.uid, profile?.businessId, profile?.role, profile?.department, department, kind]);
  return <>
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', my: 1 }}>
      <Button variant="outlined" disabled={!allowed} onClick={() => setKind('open')} sx={{ minHeight: 44 }}>פתיחה בצ׳ק ליסט</Button>
      <Button variant="text" disabled={!allowed} onClick={() => setKind('close')} sx={{ minHeight: 44 }}>קיט זריקות יומי</Button>
    </Box>
    {kind && allowed && <KitDialog key={key} department={department} kind={kind} onClose={() => setKind(null)} />}
  </>;
}
