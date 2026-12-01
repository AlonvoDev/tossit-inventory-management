import { parseCalendarDate, type CalendarDate } from '../../domain/dateEvidence';
import { calculateLastUsableDate } from '../../domain/staffLabelUsage';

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
