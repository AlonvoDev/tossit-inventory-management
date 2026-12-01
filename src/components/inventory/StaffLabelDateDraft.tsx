import React, { useId, useMemo, useState } from 'react';
import { Alert, Box, Button, IconButton, TextField, Typography } from '@mui/material';
import { Add as AddIcon, Remove as RemoveIcon, ExpandMore as ExpandIcon, ExpandLess as CollapseIcon } from '@mui/icons-material';
import { reviewStaffLabelUsage, type ReviewedStaffLabelUsage } from '../../domain/staffLabelUsage';
import {
  digits,
  evaluateStaffLabelFields,
  formatCalendarDate,
  USAGE_DAYS_MAX,
  USAGE_DAYS_MIN,
  weekday,
  type StaffLabelFields as Fields,
} from '../../features/presentation/staffLabelDraft';
import { tokens } from '../../app/theme';

/**
 * V2 — staff-label date review draft (presentation only).
 *
 * The label's handwritten date is the opening/preparation day; "+N" counts that day as day 1, so the
 * last usable day is opening + N − 1 (C1a `calculateLastUsableDate`). Confirming builds a
 * `ReviewedStaffLabelUsage` through `reviewStaffLabelUsage` — a DRAFT only. It is never added to the
 * opening payload, the offline queue or Firestore until Codex publishes the versioned writer
 * contract (C1). Real label scanning is not wired. Nothing here claims to be saved or scanned.
 */

const Ltr: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box component="span" dir="ltr" sx={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap' }}>
    {children}
  </Box>
);

// index.css sets `input[type="text"] { direction: rtl }`, which beats the dir attribute: force LTR so "+2" stays "+2".
const FIELD = { '& .MuiInputBase-root': { minHeight: 48 }, '& input': { direction: 'ltr', textAlign: 'right' } } as const;

export interface StaffLabelDateDraftProps {
  disabled?: boolean;
  /** Reports the confirmed draft (or null). Presentation state only — not an inventory input. */
  onDraftChange?: (draft: ReviewedStaffLabelUsage | null) => void;
}

export const StaffLabelDateDraft: React.FC<StaffLabelDateDraftProps> = ({ disabled = false, onDraftChange }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Fields>({ day: '', month: '', year: '', usageDays: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof Fields, boolean>>>({});
  const [attempted, setAttempted] = useState(false);
  const [draft, setDraft] = useState<ReviewedStaffLabelUsage | null>(null);

  const evaluation = useMemo(() => evaluateStaffLabelFields(fields), [fields]);
  const dateTouched = attempted || (touched.day && touched.month && touched.year);
  const showDateError = !!evaluation.errors.date && dateTouched;
  const showUsageError = !!evaluation.errors.usageDays && (attempted || touched.usageDays);

  const update = (key: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields(prev => ({ ...prev, [key]: event.target.value }));
  const blur = (key: keyof Fields) => () => setTouched(prev => ({ ...prev, [key]: true }));

  const setDraftAndReport = (next: ReviewedStaffLabelUsage | null) => {
    setDraft(next);
    onDraftChange?.(next);
  };

  const confirm = () => {
    setAttempted(true);
    const { openingDate, usageDays, lastUsableDate } = evaluation;
    if (!openingDate || usageDays === undefined || !lastUsableDate) return;
    // The derived date is recomputed by the C1a helper from the reviewed inputs, never passed in.
    setDraftAndReport(reviewStaffLabelUsage({ confirmed: true, openingDate, usageDays }));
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
                  שימוש אחרון: <Ltr>{formatCalendarDate(draft.lastUsableDate)}</Ltr> ({weekday(draft.lastUsableDate)})
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  נפתח/הוכן <Ltr>{formatCalendarDate(draft.openingDate)}</Ltr> · {draft.usageDays} {draft.usageDays === 1 ? 'יום' : 'ימים'} כולל יום הפתיחה
                </Typography>
              </Box>
              <Alert severity="info">
                טיוטה בלבד: התאריך מהתווית <strong>לא נשמר</strong> עם הפריט. התוקף נקבע כרגע לפי הקטלוג. שמירת תאריכי תוויות תופעל
                אחרי עדכון השרת.
              </Alert>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button type="button" variant="outlined" onClick={() => setDraftAndReport(null)} disabled={disabled}>
                  עריכה
                </Button>
                <Button
                  type="button"
                  variant="outlined"
                  color="error"
                  disabled={disabled}
                  onClick={() => {
                    setDraftAndReport(null);
                    setFields({ day: '', month: '', year: '', usageDays: '' });
                    setTouched({});
                    setAttempted(false);
                  }}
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
                  <Typography sx={{ fontWeight: 700 }}>
                    שימוש אחרון: <Ltr>{formatCalendarDate(evaluation.lastUsableDate)}</Ltr> ({weekday(evaluation.lastUsableDate)})
                  </Typography>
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
                  אישור טיוטה
                </Button>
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
