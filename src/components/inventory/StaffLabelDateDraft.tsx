import React, { useEffect, useId, useMemo, useState } from 'react';
import { Alert, Box, Button, IconButton, TextField, Typography } from '@mui/material';
import { Add as AddIcon, Remove as RemoveIcon, ExpandMore as ExpandIcon, ExpandLess as CollapseIcon } from '@mui/icons-material';
import { calculateLastUsableDate, reviewStaffLabelUsage, type ReviewedStaffLabelUsage } from '../../domain/staffLabelUsage';
import {
  digits,
  evaluateStaffLabelFields,
  formatCalendarDate,
  USAGE_DAYS_MAX,
  USAGE_DAYS_MIN,
  jerusalemClock,
  LABEL_OPENING_MESSAGE,
  resolveLabelOpening,
  weekday,
  type StaffLabelFields as Fields,
} from '../../features/presentation/staffLabelDraft';
import { tokens } from '../../app/theme';

/**
 * V2 — staff-label date review.
 *
 * The label's handwritten date is the opening/preparation day; "+N" counts that day as day 1, so the
 * last usable day is opening + N − 1 (C1a `calculateLastUsableDate`). Confirming builds a
 * `ReviewedStaffLabelUsage` through `reviewStaffLabelUsage`.
 *
 * `persistence` (C1 `isDatePolicyPersistenceEnabled()`, default false): when off, the confirmed draft
 * is display-only and says so. When on (V2-1), the opening form sends `datePolicy` and the server
 * decides the final expiry; an earlier label date then needs an explicit opening time, resolved with
 * `possibleJerusalemInstants` (no midnight/current-time assumption; DST skips/repeats need a choice).
 * Real label scanning is not wired. Nothing here claims a server-confirmed date.
 */

export interface LabelDraft {
  review: ReviewedStaffLabelUsage;
  /** null when persistence is off (display-only draft). */
  opening: { kind: 'today' } | { kind: 'historical'; openedAtMs: number } | null;
}

const Ltr: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box component="span" dir="ltr" sx={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap' }}>
    {children}
  </Box>
);

// index.css sets `input[type="text"] { direction: rtl }`, which beats the dir attribute: force LTR so "+2" stays "+2".
const FIELD = { '& .MuiInputBase-root': { minHeight: 48 }, '& input': { direction: 'ltr', textAlign: 'right' } } as const;

export interface StaffLabelDateDraftProps {
  disabled?: boolean;
  /** Reports the confirmed draft (or null). */
  onDraftChange?: (draft: LabelDraft | null) => void;
  /** Dirty/unresolved label entry must never silently fall back to an undated opening. */
  onReviewStateChange?: (needsReview: boolean) => void;
  /** C1 flag: the confirmed draft is sent with the opening (V2-1). Default false = display-only. */
  persistence?: boolean;
  /** Catalog shelf life of the selected product: the server never exceeds it. */
  catalogDays?: number;
  /** Injectable clock (tests). */
  now?: () => number;
}

export const StaffLabelDateDraft: React.FC<StaffLabelDateDraftProps> = ({ disabled = false, onDraftChange, onReviewStateChange, persistence = false, catalogDays, now = Date.now }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Fields>({ day: '', month: '', year: '', usageDays: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof Fields, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  const [draft, setDraft] = useState<LabelDraft | null>(null);
  const [time, setTime] = useState<{ hour: string; minute: string; choice: number | null }>({ hour: '', minute: '', choice: null });
  const [timeTouched, setTimeTouched] = useState(false);
  const hasInput = Object.values(fields).some(value => !!value.trim()) || !!time.hour.trim() || !!time.minute.trim();
  const needsReview = hasInput && !draft;
  useEffect(() => { onReviewStateChange?.(needsReview); }, [needsReview, onReviewStateChange]);

  const clearEntry = () => {
    setDraft(null);
    onDraftChange?.(null);
    setFields({ day: '', month: '', year: '', usageDays: '' });
    setTime({ hour: '', minute: '', choice: null });
    setTouched({});
    setAttempted(false);
    setTimeTouched(false);
  };

  const evaluation = useMemo(() => evaluateStaffLabelFields(fields), [fields]);
  const opening = persistence && evaluation.openingDate ? resolveLabelOpening(evaluation.openingDate, time, now()) : null;
  const openingProblem =
    !opening ? null
    : opening.kind === 'future' ? LABEL_OPENING_MESSAGE.future
    : opening.kind === 'historical' && opening.status !== 'resolved' ? LABEL_OPENING_MESSAGE[opening.status]
    : null;
  const showOpeningProblem = !!openingProblem && (attempted || timeTouched || opening?.kind === 'future');
  const capped = catalogDays !== undefined && evaluation.usageDays !== undefined && evaluation.usageDays > catalogDays && evaluation.openingDate && evaluation.lastUsableDate
    ? calculateLastUsableDate(evaluation.openingDate, catalogDays) : null;
  const dateTouched = attempted || (touched.day && touched.month && touched.year);
  const showDateError = !!evaluation.errors.date && dateTouched;
  const showUsageError = !!evaluation.errors.usageDays && (attempted || touched.usageDays);

  const update = (key: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields(prev => ({ ...prev, [key]: event.target.value }));
  const blur = (key: keyof Fields) => () => setTouched(prev => ({ ...prev, [key]: true }));

  const setDraftAndReport = (next: LabelDraft | null) => {
    setDraft(next);
    onDraftChange?.(next);
  };

  const confirm = () => {
    setAttempted(true);
    const { openingDate, usageDays, lastUsableDate } = evaluation;
    if (!openingDate || usageDays === undefined || !lastUsableDate) return;
    if (persistence && (!opening || openingProblem)) return; // unresolved: stays an editable draft
    // The derived date is recomputed by the C1a helper from the reviewed inputs, never passed in.
    const review = reviewStaffLabelUsage({ confirmed: true, openingDate, usageDays });
    setDraftAndReport({
      review,
      opening: !persistence || !opening ? null
        : opening.kind === 'historical' && opening.status === 'resolved' ? { kind: 'historical', openedAtMs: opening.openedAtMs }
        : { kind: 'today' },
    });
  };

  const step = (delta: number) => {
    const current = digits(fields.usageDays) ? Number(fields.usageDays) : 0;
    const next = Math.min(USAGE_DAYS_MAX, Math.max(USAGE_DAYS_MIN, current + delta));
    setFields(prev => ({ ...prev, usageDays: String(next) }));
    setTouched(prev => ({ ...prev, usageDays: true }));
  };

  // Enter inside these fields must never submit the surrounding opening form.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
      event.preventDefault();
      confirm();
    }
  };

  const regionId = `${id}-region`;
  const dateErrorId = `${id}-date-error`;
  const usageHelpId = `${id}-usage-help`;
  const resultId = `${id}-result`;

  return (
    <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }} data-testid="staff-label-draft">
      <Button
        type="button"
        variant="text"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={regionId}
        endIcon={open ? <CollapseIcon /> : <ExpandIcon />}
        sx={{ minHeight: 44, px: 0.5, fontWeight: 700, color: 'text.primary', justifyContent: 'space-between', width: '100%' }}
      >
        תאריך מתווית צוות {draft ? '· טיוטה מאושרת' : '(רשות)'}
      </Button>

      {open && (
        <Box id={regionId} role="group" aria-labelledby={`${id}-legend`} onKeyDown={onKeyDown} sx={{ display: 'grid', gap: 1.5, pt: 1 }}>
          <Typography id={`${id}-legend`} component="h3" sx={{ fontSize: '0.9375rem', fontWeight: 700 }}>
            תאריך פתיחה / הכנה מהתווית
          </Typography>
          <Typography variant="body2" color="text.secondary">
            יום הפתיחה נספר כיום 1: <Ltr>+2</Ltr> פירושו יום הפתיחה והיום שאחריו.
          </Typography>

          {draft ? (
            <Box sx={{ display: 'grid', gap: 1 }}>
              <Box
                role="status"
                sx={{ border: 1, borderColor: 'primary.main', bgcolor: tokens.colors.primaryTint, borderRadius: 2, px: 1.5, py: 1 }}
              >
                <Typography sx={{ fontWeight: 700 }}>
                  לפי התווית: שימוש אחרון <Ltr>{formatCalendarDate(draft.review.lastUsableDate)}</Ltr> ({weekday(draft.review.lastUsableDate)})
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  נפתח/הוכן <Ltr>{formatCalendarDate(draft.review.openingDate)}</Ltr>
                  {draft.opening?.kind === 'historical' && <> בשעה <Ltr>{jerusalemClock(draft.opening.openedAtMs)}</Ltr></>}
                  {' · '}{draft.review.usageDays} {draft.review.usageDays === 1 ? 'יום' : 'ימים'} כולל יום הפתיחה
                </Typography>
                {catalogDays !== undefined && draft.review.usageDays > catalogDays && (
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    הקטלוג מגביל ל־{catalogDays} {catalogDays === 1 ? 'יום' : 'ימים'}: לפי חישוב, לשימוש עד סוף{' '}
                    <Ltr>{formatCalendarDate(calculateLastUsableDate(draft.review.openingDate, catalogDays))}</Ltr>.
                  </Typography>
                )}
              </Box>
              {persistence ? (
                <Alert severity="info">
                  התאריך יישלח יחד עם פתיחת הפריט. <strong>התוקף הסופי נקבע בשרת</strong> (לא יאוחר מהקטלוג) ויוצג רק לאחר אישורו.
                </Alert>
              ) : (
                <Alert severity="info">
                  טיוטה בלבד: התאריך מהתווית <strong>לא נשמר</strong> עם הפריט. התוקף נקבע כרגע לפי הקטלוג. שמירת תאריכי תוויות תופעל
                  אחרי עדכון השרת.
                </Alert>
              )}
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button type="button" variant="outlined" onClick={() => setDraftAndReport(null)} disabled={disabled}>
                  עריכה
                </Button>
                <Button
                  type="button"
                  variant="outlined"
                  color="error"
                  disabled={disabled}
                  onClick={clearEntry}
                >
                  הסרת הטיוטה
                </Button>
              </Box>
            </Box>
          ) : (
            <>
              <Box
                role="group"
                aria-label="תאריך פתיחה או הכנה"
                aria-describedby={showDateError ? dateErrorId : undefined}
                sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: 1 }}
              >
                {([
                  ['day', 'יום', 2],
                  ['month', 'חודש', 2],
                  ['year', 'שנה', 4],
                ] as const).map(([key, label, max]) => (
                  <TextField
                    key={key}
                    label={label}
                    value={fields[key]}
                    onChange={update(key)}
                    onBlur={blur(key)}
                    disabled={disabled}
                    error={showDateError}
                    inputProps={{ inputMode: 'numeric', maxLength: max, dir: 'ltr', 'aria-invalid': showDateError, 'aria-describedby': showDateError ? dateErrorId : undefined }}
                    sx={FIELD}
                  />
                ))}
              </Box>
              {showDateError && (
                <Typography id={dateErrorId} role="alert" variant="body2" color="error" sx={{ mt: -0.75 }}>
                  {evaluation.errors.date}
                </Typography>
              )}

              {persistence && opening?.kind === 'historical' && (
                <Box role="group" aria-label="שעת פתיחה" sx={{ display: 'grid', gap: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    שעת הפתיחה בתאריך זה (חובה לתאריך שכבר עבר)
                  </Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, maxWidth: 260 }}>
                    {([['hour', 'שעה'], ['minute', 'דקות']] as const).map(([key, label]) => (
                      <TextField
                        key={key}
                        label={label}
                        value={time[key]}
                        onChange={e => setTime(prev => ({ ...prev, [key]: e.target.value, choice: null }))}
                        onBlur={() => setTimeTouched(true)}
                        disabled={disabled}
                        error={showOpeningProblem}
                        inputProps={{ inputMode: 'numeric', maxLength: 2, dir: 'ltr', 'aria-invalid': showOpeningProblem }}
                        sx={FIELD}
                      />
                    ))}
                  </Box>
                  {opening.instants && opening.instants.length === 2 && (
                    <Box role="radiogroup" aria-label="איזו מהשעות" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      {opening.instants.map((at, i) => (
                        <Button
                          key={at}
                          type="button"
                          role="radio"
                          aria-checked={time.choice === i}
                          variant={time.choice === i ? 'contained' : 'outlined'}
                          onClick={() => setTime(prev => ({ ...prev, choice: i }))}
                          disabled={disabled}
                        >
                          <Ltr>{jerusalemClock(at)}</Ltr>
                        </Button>
                      ))}
                    </Box>
                  )}
                </Box>
              )}
              {showOpeningProblem && (
                <Typography role="alert" variant="body2" color="error">
                  {openingProblem}
                </Typography>
              )}

              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                <IconButton
                  aria-label="הפחתת יום"
                  onClick={() => step(-1)}
                  disabled={disabled}
                  sx={{ width: 48, height: 48, border: 1, borderColor: tokens.colors.control, borderRadius: 2 }}
                >
                  <RemoveIcon />
                </IconButton>
                <TextField
                  label="ימי שימוש (+N)"
                  value={fields.usageDays}
                  onChange={update('usageDays')}
                  onBlur={blur('usageDays')}
                  disabled={disabled}
                  error={showUsageError}
                  helperText={showUsageError ? evaluation.errors.usageDays : 'כולל יום הפתיחה'}
                  FormHelperTextProps={{ id: usageHelpId, role: showUsageError ? 'alert' : undefined }}
                  inputProps={{ inputMode: 'numeric', maxLength: 4, dir: 'ltr', 'aria-invalid': showUsageError, 'aria-describedby': usageHelpId }}
                  sx={{ ...FIELD, flex: 1, minWidth: 0 }}
                />
                <IconButton
                  aria-label="הוספת יום"
                  onClick={() => step(1)}
                  disabled={disabled}
                  sx={{ width: 48, height: 48, border: 1, borderColor: tokens.colors.control, borderRadius: 2 }}
                >
                  <AddIcon />
                </IconButton>
              </Box>

              <Box
                id={resultId}
                role="status"
                aria-live="polite"
                sx={{ borderInlineStart: 3, borderColor: evaluation.lastUsableDate ? 'primary.main' : 'divider', px: 1.5, py: 0.5 }}
              >
                {evaluation.lastUsableDate ? (
                  <>
                    <Typography sx={{ fontWeight: 700 }}>
                      שימוש אחרון: <Ltr>{formatCalendarDate(evaluation.lastUsableDate)}</Ltr> ({weekday(evaluation.lastUsableDate)})
                    </Typography>
                    {capped && (
                      <Typography variant="body2">
                        הקטלוג מגביל ל־{catalogDays} ימים: לפי חישוב, לשימוש עד סוף <Ltr>{formatCalendarDate(capped)}</Ltr>.
                      </Typography>
                    )}
                  </>
                ) : evaluation.errors.result ? (
                  <Typography role="alert" color="error">{evaluation.errors.result}</Typography>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    הזן תאריך ומספר ימים כדי לחשב את יום השימוש האחרון.
                  </Typography>
                )}
              </Box>

              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                <Button type="button" variant="outlined" onClick={confirm} disabled={disabled}>
                  {persistence ? 'אישור התאריך' : 'אישור טיוטה'}
                </Button>
                {persistence && needsReview && (
                  <Button type="button" variant="text" onClick={clearEntry} disabled={disabled}>
                    ביטול הזנת תאריך
                  </Button>
                )}
                <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 200px' }}>
                  סריקת תווית עדיין אינה זמינה; הזנה ידנית בלבד.
                </Typography>
              </Box>
            </>
          )}
        </Box>
      )}
    </Box>
  );
};
