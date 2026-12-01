// V2: staff-label date review draft (presentation only; no persistence, no scanning).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaffLabelDateDraft } from './StaffLabelDateDraft';
import { evaluateStaffLabelFields } from '../../features/presentation/staffLabelDraft';
import { AppearanceProvider } from '../../features/appearance/AppearanceProvider';
import { AccessibilityMenu } from '../../features/appearance/AccessibilityMenu';

const open = async () => {
  await userEvent.click(screen.getByRole('button', { name: /תאריך מתווית צוות/ }));
  return screen.getByRole('group', { name: 'תאריך פתיחה / הכנה מהתווית' });
};
const field = (name: string) => screen.getByRole('textbox', { name });
const fill = (values: Partial<Record<'יום' | 'חודש' | 'שנה' | 'ימי שימוש (+N)', string>>) => {
  for (const [name, value] of Object.entries(values)) fireEvent.change(field(name), { target: { value } });
};
const result = () => screen.getAllByRole('status').find(el => el.textContent?.includes('שימוש אחרון') || el.textContent?.includes('הזן תאריך'))!;

describe('evaluateStaffLabelFields (pure)', () => {
  const base = { day: '25', month: '11', year: '2026', usageDays: '2' };
  it.each([
    ['1', '25.11.2026'],
    ['2', '26.11.2026'],
    ['3', '27.11.2026'],
  ])('+%s counts the opening day as day 1', (usageDays, expected) => {
    const { lastUsableDate, errors } = evaluateStaffLabelFields({ ...base, usageDays });
    expect(errors).toEqual({});
    const d = lastUsableDate!;
    expect(`${String(d.day).padStart(2, '0')}.${String(d.month).padStart(2, '0')}.${d.year}`).toBe(expected);
  });

  it('rolls over months and years', () => {
    expect(evaluateStaffLabelFields({ day: '31', month: '12', year: '2026', usageDays: '2' }).lastUsableDate).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it.each([
    [{ ...base, year: '' }, 'date', /השנה אינה נקבעת אוטומטית/],
    [{ ...base, year: '26' }, 'date', /שנה מלאה בת 4 ספרות/],
    [{ ...base, day: '31', month: '2' }, 'date', /אינו קיים בלוח השנה/],
    [{ ...base, day: '2a' }, 'date', /ספרות בלבד/],
    [{ ...base, usageDays: '+2' }, 'usageDays', /בין 1 ל־3650/],
    [{ ...base, usageDays: '0' }, 'usageDays', /בין 1 ל־3650/],
    [{ ...base, usageDays: '1.5' }, 'usageDays', /בין 1 ל־3650/],
    [{ ...base, usageDays: '3651' }, 'usageDays', /בין 1 ל־3650/],
    [{ day: '31', month: '12', year: '9999', usageDays: '2' }, 'result', /מחוץ לטווח/],
  ] as const)('rejects %j without inventing values', (fields, key, message) => {
    const { errors, lastUsableDate } = evaluateStaffLabelFields(fields);
    expect(errors[key]).toMatch(message);
    expect(lastUsableDate).toBeUndefined();
  });
});

describe('StaffLabelDateDraft', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is collapsed by default and expands with aria-expanded', async () => {
    render(<StaffLabelDateDraft />);
    const toggle = screen.getByRole('button', { name: /תאריך מתווית צוות/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: 'יום' })).toBeNull();
    await open();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows the calculated last usable date live; +2 = opening day and the next day', async () => {
    render(<StaffLabelDateDraft />);
    await open();
    expect(result()).toHaveTextContent('הזן תאריך ומספר ימים');
    fill({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
    expect(result()).toHaveTextContent('שימוש אחרון: 26.11.2026');
    expect(result()).toHaveAttribute('aria-live', 'polite');
  });

  it('stepper buttons are named, 44px+ and clamp to the 1–3650 range', async () => {
    render(<StaffLabelDateDraft />);
    await open();
    const minus = screen.getByRole('button', { name: 'הפחתת יום' });
    const plus = screen.getByRole('button', { name: 'הוספת יום' });
    expect(getComputedStyle(plus).height).toBe('48px');
    await userEvent.click(plus);
    expect(field('ימי שימוש (+N)')).toHaveValue('1');
    await userEvent.click(minus);
    expect(field('ימי שימוש (+N)')).toHaveValue('1');
    await userEvent.click(plus);
    expect(field('ימי שימוש (+N)')).toHaveValue('2');
  });

  it('inline validation: errors appear after blur/attempt, with aria-invalid; no draft is created', async () => {
    const onDraftChange = vi.fn();
    render(<StaffLabelDateDraft onDraftChange={onDraftChange} />);
    await open();
    fill({ יום: '31', חודש: '2', 'ימי שימוש (+N)': '+2' });
    expect(screen.queryByRole('alert')).toBeNull(); // not before touching
    await userEvent.click(screen.getByRole('button', { name: 'אישור טיוטה' }));
    expect(screen.getByText('יש להזין יום, חודש ושנה. השנה אינה נקבעת אוטומטית.')).toBeInTheDocument();
    expect(field('שנה')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('יש להזין מספר ימים שלם בין 1 ל־3650.')).toBeInTheDocument();
    expect(field('ימי שימוש (+N)')).toHaveAttribute('aria-invalid', 'true');
    fill({ שנה: '2026' });
    expect(screen.getByText('התאריך אינו קיים בלוח השנה.')).toBeInTheDocument();
    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it('confirming creates a reviewed draft (via reviewStaffLabelUsage) and says it is NOT saved', async () => {
    const onDraftChange = vi.fn();
    render(<StaffLabelDateDraft onDraftChange={onDraftChange} />);
    await open();
    fill({ יום: '30', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '3' });
    await userEvent.click(screen.getByRole('button', { name: 'אישור טיוטה' }));
    expect(onDraftChange).toHaveBeenLastCalledWith({
      review: {
        source: 'staff-label', confirmed: true,
        openingDate: { year: 2026, month: 11, day: 30 }, usageDays: 3, lastUsableDate: { year: 2026, month: 12, day: 2 },
      },
      opening: null, // persistence off: display-only draft
    });
    expect(screen.getByText(/לפי התווית: שימוש אחרון/)).toHaveTextContent('02.12.2026');
    expect(screen.getByText(/לא נשמר/)).toBeInTheDocument();
    expect(screen.queryByText(/נשמר בהצלחה|נסרק/)).toBeNull();
    expect(screen.getByRole('button', { name: /טיוטה מאושרת/ })).toBeInTheDocument();
    // Editing returns to the fields with the values kept; removing clears everything.
    await userEvent.click(screen.getByRole('button', { name: 'עריכה' }));
    expect(onDraftChange).toHaveBeenLastCalledWith(null);
    expect(field('יום')).toHaveValue('30');
    await userEvent.click(screen.getByRole('button', { name: 'אישור טיוטה' }));
    await userEvent.click(screen.getByRole('button', { name: 'הסרת הטיוטה' }));
    expect(field('יום')).toHaveValue('');
  });

  it('keyboard: Enter in a field confirms the draft and never submits the surrounding form', async () => {
    const onSubmit = vi.fn(e => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <StaffLabelDateDraft />
        <button type="submit">פתח פריט</button>
      </form>,
    );
    await open();
    fill({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
    field('ימי שימוש (+N)').focus();
    await userEvent.keyboard('{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/לא נשמר/)).toBeInTheDocument();
  });

  it('keyboard: Tab order follows the reading order of the controls', async () => {
    render(<StaffLabelDateDraft />);
    await open();
    field('יום').focus();
    const order: string[] = [];
    for (let i = 0; i < 6; i++) {
      order.push(document.activeElement?.getAttribute('aria-label') ?? (document.activeElement as HTMLInputElement)?.labels?.[0]?.textContent ?? '');
      await userEvent.tab();
    }
    expect(order.map(s => s.replace(/\s*\*$/, ''))).toEqual(['יום', 'חודש', 'שנה', 'הפחתת יום', 'ימי שימוש (+N)', 'הוספת יום']);
  });

  it('typed values survive an appearance switch (no remount)', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    render(
      <AppearanceProvider>
        <AccessibilityMenu />
        <StaffLabelDateDraft />
      </AppearanceProvider>,
    );
    await open();
    fill({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
    const day = field('יום');
    await userEvent.click(screen.getByRole('button', { name: 'נגישות' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'כהה' }));
    await waitFor(() => expect(document.documentElement.dataset.appearance).toBe('dark'));
    expect(field('יום')).toBe(day);
    expect(field('שנה')).toHaveValue('2026');
    expect(within(result()).getByText(/26.11.2026/)).toBeInTheDocument();
  });

  describe('V2-1 with persistence on', () => {
    const NOW = Date.UTC(2026, 10, 25, 10, 0);
    it('repeated DST minute: offers both instants as radios and confirms only after an explicit choice', async () => {
      const onDraftChange = vi.fn();
      render(<StaffLabelDateDraft persistence now={() => NOW} onDraftChange={onDraftChange} />);
      await open();
      fill({ יום: '25', חודש: '10', שנה: '2026', 'ימי שימוש (+N)': '2' });
      fireEvent.change(field('שעה'), { target: { value: '01' } });
      fireEvent.change(field('דקות'), { target: { value: '30' } });
      const radios = within(screen.getByRole('radiogroup', { name: 'איזו מהשעות' })).getAllByRole('radio');
      expect(radios).toHaveLength(2);
      expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false']);
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
      expect(screen.getByText(/התקיימה פעמיים/)).toBeInTheDocument();
      expect(onDraftChange).not.toHaveBeenCalled();
      await userEvent.click(radios[1]);
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
      const draft = onDraftChange.mock.calls[onDraftChange.mock.calls.length - 1][0];
      expect(draft.opening.kind).toBe('historical');
      expect(draft.opening.openedAtMs).toBe(Date.UTC(2026, 9, 24, 23, 30)); // second 01:30 (UTC+2)
    });

    it('skipped DST minute: explained, cannot be confirmed', async () => {
      const onDraftChange = vi.fn();
      render(<StaffLabelDateDraft persistence now={() => NOW} onDraftChange={onDraftChange} />);
      await open();
      fill({ יום: '27', חודש: '3', שנה: '2026', 'ימי שימוש (+N)': '2' });
      fireEvent.change(field('שעה'), { target: { value: '02' } });
      fireEvent.change(field('דקות'), { target: { value: '30' } });
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
      expect(screen.getByText(/לא התקיימה בישראל בתאריך זה/)).toBeInTheDocument();
      expect(onDraftChange).not.toHaveBeenCalled();
    });

    it('time fields appear only for an earlier date; persistence off never asks for a time', async () => {
      const { unmount } = render(<StaffLabelDateDraft persistence now={() => NOW} />);
      await open();
      fill({ יום: '25', חודש: '11', שנה: '2026' });
      expect(screen.queryByRole('textbox', { name: 'שעה' })).toBeNull();
      fill({ יום: '24' });
      expect(screen.getByRole('textbox', { name: 'שעה' })).toBeInTheDocument();
      unmount();
      render(<StaffLabelDateDraft now={() => NOW} />);
      await open();
      fill({ יום: '24', חודש: '11', שנה: '2026' });
      expect(screen.queryByRole('textbox', { name: 'שעה' })).toBeNull();
    });
  });
});
