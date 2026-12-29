import { parseCalendarDate, type CalendarDate } from '../../domain/dateEvidence';
import { calculateLastUsableDate } from '../../domain/staffLabelUsage';
import { jerusalemDate, possibleJerusalemInstants, type EffectiveExpiry } from '../../domain/datePolicy';

/** V2 presentation helpers for the staff-label review draft (validation and display only; no persistence). */
export const USAGE_DAYS_MIN = 1;
export const USAGE_DAYS_MAX = 3650;

export interface StaffLabelFields {
  day: string;
  month: string;
  year: string;
  usageDays: string;
}

export type StaffLabelErrors = Partial<Record<'date' | 'usageDays' | 'result', string>>;

export const digits = (value: string) => /^\d+$/.test(value.trim());

/** Pure validation used by the component and its tests. Never infers a year or time. */
export function evaluateStaffLabelFields(fields: StaffLabelFields): { errors: StaffLabelErrors; openingDate?: CalendarDate; usageDays?: number; lastUsableDate?: CalendarDate } {
  const errors: StaffLabelErrors = {};
  const { day, month, year, usageDays } = fields;
  let openingDate: CalendarDate | undefined;
  if (!day.trim() || !month.trim() || !year.trim()) {
    errors.date = 'יש להזין יום, חודש ושנה. השנה אינה נקבעת אוטומטית.';
  } else if (!digits(day) || !digits(month) || !digits(year)) {
    errors.date = 'יש להזין ספרות בלבד.';
  } else if (year.trim().length !== 4) {
    errors.date = 'יש להזין שנה מלאה בת 4 ספרות.';
  } else {
    try {
      openingDate = parseCalendarDate({ year: Number(year), month: Number(month), day: Number(day) });
    } catch {
      errors.date = 'התאריך אינו קיים בלוח השנה.';
    }
  }
  let count: number | undefined;
  if (!digits(usageDays) || Number(usageDays) < USAGE_DAYS_MIN || Number(usageDays) > USAGE_DAYS_MAX) {
    errors.usageDays = `יש להזין מספר ימים שלם בין ${USAGE_DAYS_MIN} ל־${USAGE_DAYS_MAX}.`;
  } else {
    count = Number(usageDays);
  }
  let lastUsableDate: CalendarDate | undefined;
  if (openingDate && count !== undefined) {
    try {
      lastUsableDate = calculateLastUsableDate(openingDate, count);
    } catch {
      errors.result = 'התאריך המחושב מחוץ לטווח הנתמך.';
    }
  }
  return { errors, openingDate, usageDays: count, lastUsableDate };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const formatCalendarDate = (d: CalendarDate) => `${pad(d.day)}.${pad(d.month)}.${d.year}`;
export const weekday = (d: CalendarDate) => {
  const date = new Date(0);
  date.setUTCFullYear(d.year, d.month - 1, d.day); // calendar carrier only; no local instant
  return new Intl.DateTimeFormat('he-IL', { weekday: 'long', timeZone: 'UTC' }).format(date);
};

// ---------------------------------------------------------------------------------------------
// V2-1: resolving the opening instant for a confirmed label date (C1 `possibleJerusalemInstants`).
// A label dated today is an "opening now": the form's captured instant is used. An earlier date
// needs an explicit local time; nothing is assumed (no midnight, no current time). A skipped DST
// minute has no instant; a repeated minute needs an explicit choice.
// ---------------------------------------------------------------------------------------------
export type LabelOpening =
  | { kind: 'today' }
  | { kind: 'future' }
  | { kind: 'historical'; status: 'missing-time' | 'invalid-time' | 'skipped' | 'ambiguous'; instants?: number[] }
  | { kind: 'historical'; status: 'resolved'; openedAtMs: number; instants: number[] };

const dateKey = (d: CalendarDate) => d.year * 10000 + d.month * 100 + d.day;

export function resolveLabelOpening(
  openingDate: CalendarDate,
  time: { hour: string; minute: string; choice: number | null },
  nowMs: number,
): LabelOpening {
  const today = jerusalemDate(nowMs);
  if (dateKey(openingDate) > dateKey(today)) return { kind: 'future' };
  if (dateKey(openingDate) === dateKey(today)) return { kind: 'today' };
  if (!time.hour.trim() || !time.minute.trim()) return { kind: 'historical', status: 'missing-time' };
  if (!digits(time.hour) || !digits(time.minute) || Number(time.hour) > 23 || Number(time.minute) > 59) {
    return { kind: 'historical', status: 'invalid-time' };
  }
  let instants: number[];
  try {
    instants = possibleJerusalemInstants(openingDate, Number(time.hour), Number(time.minute));
  } catch {
    return { kind: 'historical', status: 'invalid-time' };
  }
  if (instants.length === 0) return { kind: 'historical', status: 'skipped' };
  const pick = instants.length === 1 ? instants[0] : time.choice !== null ? instants[time.choice] : undefined;
  if (pick === undefined) return { kind: 'historical', status: 'ambiguous', instants };
  if (pick > nowMs) return { kind: 'future' };
  return { kind: 'historical', status: 'resolved', openedAtMs: pick, instants };
}

export const LABEL_OPENING_MESSAGE: Record<'future' | 'missing-time' | 'invalid-time' | 'skipped' | 'ambiguous', string> = {
  future: 'תאריך הפתיחה אינו יכול להיות בעתיד.',
  'missing-time': 'לתאריך פתיחה שכבר עבר נדרשת שעת פתיחה. היא לא נקבעת אוטומטית.',
  'invalid-time': 'יש להזין שעה תקינה (00–23) ודקות (00–59).',
  skipped: 'השעה הזו לא התקיימה בישראל בתאריך זה (מעבר לשעון קיץ). יש לבחור שעה אחרת.',
  ambiguous: 'השעה הזו התקיימה פעמיים בתאריך זה (מעבר לשעון חורף). יש לבחור איזו מהן.',
};

const SOURCE_LABEL: Record<EffectiveExpiry['limitingSource'], string> = {
  catalog: 'זמן התוקף בקטלוג',
  'staff-days': 'ימי השימוש בתווית',
  'manufacturer-expiry': 'תוקף היצרן',
  'label-expiry': 'התוקף שבתווית',
};
export const limitingSourceLabel = (source: EffectiveExpiry['limitingSource']) => SOURCE_LABEL[source];

const clockFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
/** e.g. "01:30 GMT+3" — distinguishes the two occurrences of a repeated local minute. */
export const jerusalemClock = (ms: number) => clockFmt.format(ms);
