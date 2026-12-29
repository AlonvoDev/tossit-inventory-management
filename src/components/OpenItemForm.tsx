import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  FormControl,
  FormHelperText,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  TextField,
} from '@mui/material';
import { useAuth } from '../context/AuthContext';
import { getBusinessProducts } from '../api/productsAPI';
import { getBusinessFridges } from '../api/fridgesAPI';
import { isDatePolicyPersistenceEnabled, openInventoryItem } from '../api/inventoryOperations';
import type { Product } from '../types/Product';
import type { Fridge } from '../types/Fridge';
import type { Department, OpenInventoryItemInput, WriteReceipt } from '../domain/contracts';
import { departmentLabel, normalizeDepartment } from '../app/access';
import { tokens } from '../app/theme';
import { errorMessage } from '../features/common/errorMessage';
import { amountError, Intent, nextIntent, parseAmount, shiftBlocksOpening, unitLabel } from '../features/inventory/openItem';
import { StaffLabelDateDraft, type LabelDraft } from './inventory/StaffLabelDateDraft';
import { calculateDateExpiry, datePolicyKey, jerusalemDate, type DatePolicyV2 } from '../domain/datePolicy';
import { formatCalendarDate, limitingSourceLabel } from '../features/presentation/staffLabelDraft';

interface OpenItemFormProps {
  /** Canonical department whose catalog is offered. */
  department: Department;
  onItemAdded?: (receipt: WriteReceipt) => void;
  disabled?: boolean;
  /**
   * Optional, presentation-only (UI2-R1): reports while an opening request is unresolved so the
   * surrounding dialog can refuse dismissal and keep this form, its values and its intent mounted.
   */
  onBusyChange?: (busy: boolean) => void;
}

const formatExpiry = (ms: number) =>
  new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);

/**
 * Open an inventory batch. Name, unit and expiry come from the catalog on the server; the form
 * sends product, fridge, amount, the opening instant and an explicit opt-in date policy. Success is shown only for a
 * receipt; a failed send keeps the same operation ID so a retry cannot create a duplicate.
 */
const OpenItemForm: React.FC<OpenItemFormProps> = ({ department, onItemAdded, disabled = false, onBusyChange }) => {
  const { businessId, role, isOnShift, isOffline } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [fridges, setFridges] = useState<Fridge[]>([]);
  const [loading, setLoading] = useState(true);
  const wasOffline = useRef(isOffline);
  useEffect(() => { if (isOffline) wasOffline.current = true; }, [isOffline]);
  const [retry, setRetry] = useState(0);
  const [missingFridges, setMissingFridges] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [productId, setProductId] = useState('');
  const [fridgeId, setFridgeId] = useState('');
  const [amountRaw, setAmountRaw] = useState('1');
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ severity: 'success' | 'info'; text: string } | null>(null);
  // V2: confirmed staff-label draft. Sent as `datePolicy` only when the C1 flag is on (V2-1); otherwise display-only.
  const [labelDraft, setLabelDraft] = useState<LabelDraft | null>(null);
  const [labelNeedsReview, setLabelNeedsReview] = useState(false);
  const datePersistence = isDatePolicyPersistenceEnabled();
  const [labelDraftKey, setLabelDraftKey] = useState(0);
  const intent = useRef<Intent | null>(null);
  useEffect(() => {
    onBusyChange?.(submitting);
  }, [submitting, onBusyChange]);
  // Never leave a wrapper locked if the form unmounts.
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setProducts([]);
    setFridges([]);
    setMissingFridges(false);
    Promise.all([getBusinessProducts(businessId), getBusinessFridges(businessId).catch(err => {
      // A fridge is optional. Never downgrade a permission or validation error.
      if (err?.code !== 'unavailable') throw err;
      return null;
    })])
      .then(([productList, fridgeList]) => {
        if (cancelled) return;
        setProducts(productList.filter(p => normalizeDepartment(p.area) === department));
        setMissingFridges(fridgeList === null);
        setFridges((fridgeList ?? []).filter(f => normalizeDepartment(f.department) === department));
      })
      .catch(err => {
        console.error('Error loading catalog:', err);
        if (!cancelled) setLoadError(err?.code === 'unavailable'
          ? 'רשימת המוצרים אינה זמינה במכשיר. יש להתחבר לאינטרנט ולנסות שוב.'
          : errorMessage(err, 'טעינת רשימת המוצרים נכשלה.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, department, retry]);

  useEffect(() => {
    if (isOffline || !loadError) return;
    // A failed offline load can finish after connectivity returns.
    if (wasOffline.current) {
      wasOffline.current = false;
      setRetry(n => n + 1);
    }
  }, [isOffline, loadError]);

  const product = useMemo(() => products.find(p => p.id === productId), [products, productId]);
  const unit = product?.type ?? 'units';
  const blockedByShift = shiftBlocksOpening(role, !!isOnShift);
  const blockedReason = blockedByShift ? 'יש להתחיל משמרת כדי לפתוח פריטים.' : null;
  const formDisabled = disabled || submitting || !!blockedReason;

  const selectProduct = (id: string) => {
    const next = products.find(p => p.id === id);
    setProductId(id);
    setAmountRaw('1');
    setAmountInvalid(false);
    setFridgeId(next?.fridgeId && fridges.some(f => f.id === next.fridgeId) ? next.fridgeId : '');
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formDisabled) return;
    setError(null);
    setNotice(null);
    if (!product?.id) {
      setError('יש לבחור מוצר');
      return;
    }
    const amount = parseAmount(amountRaw, unit);
    if (amount === null) {
      // Shown once, on the field itself (helper text), and focused so a phone user sees it with the keyboard up.
      setAmountInvalid(true);
      amountRef.current?.focus();
      return;
    }
    if (datePersistence && labelNeedsReview) {
      setError('יש לאשר את תאריך התווית או לבטל את הזנתו לפני פתיחת הפריט.');
      return;
    }

    // V2-1: a confirmed label draft becomes the C1 `datePolicy` (flag on). An earlier label date carries its
    // explicitly chosen opening instant; a draft without a resolved instant is never sent.
    const sendPolicy = datePersistence && labelDraft?.opening ? labelDraft : null;
    const datePolicy: DatePolicyV2 | undefined = sendPolicy ? { version: 2, usageDays: sendPolicy.review.usageDays } : undefined;
    const historicalAt = sendPolicy?.opening?.kind === 'historical' ? sendPolicy.opening.openedAtMs : null;

    // Immutable retries: the intent key includes the policy and the chosen instant, so a retry resends the
    // exact same input under the same operation ID, and any change is a deliberate new submission.
    const current = nextIntent(
      intent.current,
      JSON.stringify([product.id, fridgeId, amount, department, datePolicyKey(datePolicy), historicalAt,
        sendPolicy?.review.openingDate ?? null]),
      () => Date.now(),
      () => crypto.randomUUID(),
    );
    intent.current = current;
    const openedAtMs = historicalAt ?? current.openedAtMs;
    if (sendPolicy?.opening?.kind === 'today') {
      const today = jerusalemDate(openedAtMs);
      const label = sendPolicy.review.openingDate;
      if (today.year !== label.year || today.month !== label.month || today.day !== label.day) {
        intent.current = null;
        setError('תאריך התווית כבר אינו היום. יש לעדכן את תאריך הפתיחה (ולהזין שעה) או להסיר אותו.');
        return;
      }
    }

    const input: OpenInventoryItemInput = {
      operationId: current.operationId,
      productId: product.id,
      amount,
      fridgeId: fridgeId || undefined,
      openedAtMs,
      ...(datePolicy ? { datePolicy } : {}),
    };

    setSubmitting(true);
    try {
      const receipt = await openInventoryItem(input);
      intent.current = null;
      if (datePolicy) {
        // Synced: show only the server-confirmed inclusive last usable day and what limited it.
        // Pending: a device calculation, explicitly not confirmed (no effectiveExpiry on pending receipts).
        if (receipt.state === 'synced' && receipt.effectiveExpiry) {
          const e = receipt.effectiveExpiry;
          setNotice({
            severity: 'success',
            text: `"${product.name}" נפתח. לשימוש עד סוף ${formatCalendarDate(e.lastUsableDate)} (נקבע בשרת לפי ${limitingSourceLabel(e.limitingSource)}).`,
          });
        } else {
          let preview = '';
          try {
            preview = ` לפי חישוב המכשיר: לשימוש עד סוף ${formatCalendarDate(calculateDateExpiry(openedAtMs, product.shelfLifeDays, datePolicy).lastUsableDate)}; התוקף הסופי ייקבע בשרת בעת השליחה.`;
          } catch {
            preview = ' התוקף ייקבע בשרת בעת השליחה.';
          }
          setNotice({
            severity: 'info',
            text: `"${product.name}" נשמר במכשיר וממתין לשליחה לשרת. הוא עדיין לא נשמר בשרת. תאריך התווית נשמר במכשיר יחד עם הפתיחה.${preview}`,
          });
        }
      } else {
        const expiry = formatExpiry(openedAtMs + product.shelfLifeDays * 24 * 60 * 60 * 1000);
        // Flag off (or unresolved draft): the label date is not sent; say so instead of implying it was saved.
        const draftNote = labelDraft ? ' תאריך התווית לא נשמר עם הפריט (טיוטה בלבד).' : '';
        setNotice(
          receipt.state === 'synced'
            ? { severity: 'success', text: `"${product.name}" נפתח. תוקף עד ${expiry}.${draftNote}` }
            : { severity: 'info', text: `"${product.name}" נשמר במכשיר וממתין לשליחה לשרת. הוא עדיין לא נשמר בשרת.${draftNote}` },
        );
      }
      setLabelDraft(null);
      setLabelNeedsReview(false);
      setLabelDraftKey(k => k + 1);
      setProductId('');
      setFridgeId('');
      setAmountRaw('1');
      onItemAdded?.(receipt);
    } catch (err) {
      console.error('Error opening item:', err);
      const code = (err as { code?: unknown } | null)?.code;
      setError(
        code === 'unavailable'
          ? 'השליחה לא הושלמה והפריט לא נשמר. נסה שוב — ניסיון חוזר לא ייצור פריט כפול.'
          : datePolicy && code === 'invalid-input'
            ? 'השרת דחה את תאריך התווית או את הפתיחה. הפריט לא נשמר. יש לבדוק את התאריך ולשלוח שוב.'
            : errorMessage(err, 'פתיחת הפריט נכשלה. הפריט לא נשמר.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  // The heading is owned by the surrounding dialog ("פתיחת פריט — <מחלקה>"); the form keeps an accessible name.
  return (
    <Box
      component="form"
      onSubmit={handleSubmit}
      noValidate
      aria-label={`פתיחת פריט — ${departmentLabel(department)}`}
      sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pb: 2 }}>
        {isOffline && !blockedReason && !loadError && (
          <Alert severity="info">אין חיבור. הפריט יישמר במכשיר וישלח לשרת כשהחיבור יחזור.</Alert>
        )}
        {blockedReason && <Alert severity="warning">{blockedReason}</Alert>}
        {loadError && <Alert severity="error" action={<Button color="inherit" onClick={() => setRetry(n => n + 1)}>נסה שוב</Button>}>{loadError}</Alert>}

        {missingFridges && <Alert severity="warning">רשימת המקררים אינה זמינה. אפשר לפתוח פריט ללא מקרר.</Alert>}
        <FormControl fullWidth disabled={formDisabled || loading || !!loadError}>
          <InputLabel id="product-select-label">מוצר</InputLabel>
          <Select
            labelId="product-select-label"
            value={productId}
            label="מוצר"
            onChange={e => selectProduct(e.target.value)}
            sx={{ minHeight: 48 }}
          >
            {products.map(p => (
              <MenuItem key={p.id} value={p.id} sx={{ minHeight: 48, whiteSpace: 'normal' }}>
                {p.name} ({unitLabel(p.type)}, {p.shelfLifeDays} ימים)
              </MenuItem>
            ))}
          </Select>
          {!loading && !loadError && products.length === 0 && (
            <FormHelperText error>אין מוצרים בקטלוג של מחלקת {departmentLabel(department)}</FormHelperText>
          )}
        </FormControl>

        <FormControl fullWidth disabled={formDisabled || loading || fridges.length === 0}>
          <InputLabel id="fridge-select-label">מקרר (אופציונלי)</InputLabel>
          <Select
            labelId="fridge-select-label"
            value={fridgeId}
            label="מקרר (אופציונלי)"
            onChange={e => {
              setFridgeId(e.target.value);
              setNotice(null);
            }}
            sx={{ minHeight: 48 }}
          >
            <MenuItem value="" sx={{ minHeight: 48 }}>ללא מקרר</MenuItem>
            {fridges.map(f => (
              <MenuItem key={f.id} value={f.id ?? ''} sx={{ minHeight: 48 }}>
                {f.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <TextField
          fullWidth
          label="כמות"
          value={amountRaw}
          inputRef={amountRef}
          onChange={e => {
            setAmountRaw(e.target.value);
            setAmountInvalid(false);
            setNotice(null);
          }}
          error={amountInvalid}
          helperText={
            amountInvalid ? amountError(unit) : !product ? 'בחר מוצר כדי להזין כמות' : unit === 'kg' ? 'אפשר משקל עשרוני, למשל 0.5' : 'מספר שלם של יחידות'
          }
          disabled={formDisabled || !product}
          inputProps={{
            inputMode: unit === 'kg' ? 'decimal' : 'numeric',
            dir: 'ltr',
            'aria-label': 'כמות',
            'aria-invalid': amountInvalid,
            enterKeyHint: 'done',
          }}
          InputProps={{
            sx: { minHeight: 48 },
            endAdornment: product ? <InputAdornment position="end">{unitLabel(product.type)}</InputAdornment> : undefined,
          }}
        />

        {/* V2: optional staff-label date (review draft only; see StaffLabelDateDraft). */}
        <StaffLabelDateDraft
          key={labelDraftKey}
          disabled={formDisabled}
          onDraftChange={setLabelDraft}
          onReviewStateChange={setLabelNeedsReview}
          persistence={datePersistence}
          catalogDays={product?.shelfLifeDays}
        />
      </Box>

      {/* Sticky action footer: the submit button and the result stay reachable with the keyboard open. */}
      <Box
        data-testid="open-item-footer"
        sx={{
          position: 'sticky',
          bottom: 0,
          mt: 'auto',
          pt: 1.5,
          pb: 'max(8px, env(safe-area-inset-bottom))',
          bgcolor: tokens.colors.surfaceRaised, // same surface as the dialog in both appearances
          borderTop: 1,
          borderColor: 'divider',
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          zIndex: 1,
        }}
      >
        {error && (
          <Alert severity="error" role="alert">
            {error}
          </Alert>
        )}
        {notice && (
          <Alert severity={notice.severity} role="status">
            {notice.text}
          </Alert>
        )}
        <Button type="submit" variant="contained" fullWidth disabled={formDisabled || !product} sx={{ minHeight: 48, fontSize: '1rem' }}>
          {submitting ? 'שולח...' : 'פתח פריט'}
        </Button>
      </Box>
    </Box>
  );
};

export default OpenItemForm;
