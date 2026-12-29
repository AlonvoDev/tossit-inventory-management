import { useEffect, useRef, useState } from 'react';
import { Button } from '@mui/material';
import ArrowBack from '@mui/icons-material/ArrowBack';
import Add from '@mui/icons-material/Add';
import TouchAppOutlined from '@mui/icons-material/TouchAppOutlined';
import { resolve, snapshot, start, stages } from '../../demo/scenario';
import { formatDateTime } from '../presentation/inventoryDisplay';
import { parseAmount } from '../inventory/openItem';
import { OpeningLabel } from './OpeningLabel';

const steps = [
  ['פתיחת פריט', 'בוחרים מוצר וכמות. TossIt מחשבת את התוקף לפי ימי השימוש של המוצר.'],
  ['מה צריך לבדוק?', 'למחרת מיץ הלימון כבר פג תוקף. בדקו מה נשאר בבקבוק ועדכנו את מצבו.'],
  ['כמה באמת נזרק?', 'השתמשתם בהכול? בחרו ״נגמר״. שפכתם חלק? רשמו רק את הכמות שנזרקה.'],
  ['מה נשאר לטיפול?', 'התזכורת הבאה כוללת רק פריטים שטרם טופלו. אפשר להפעיל התראות מהתפריט במכשיר.'],
  ['מה המנהל רואה בבוקר?', 'חלב הסויה עבר לבדיקת המנהל. בדוחות אפשר לעקוב אחרי הפחת לאורך זמן.'],
] as const;

export function ShiftGuide({ onClose, onStart }: { onClose: () => void; onStart?: () => void }) {
  const [step, go] = useState(0);
  const [amount, edit] = useState('75');
  const [finished, finish] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const sample = start('staff');
  const lemon = sample.items[0];
  const ml = parseAmount(amount, 'ml') ?? 0;
  const valid = finished || (ml > 0 && ml <= lemon.ml);
  const closed = resolve(sample, lemon.id, finished ? { action: 'finished' } :
    { action: 'discarded', discardedAmount: ml, reason: 'expired' });
  const reminder = snapshot({ ...closed, step: 1 });
  const morning = snapshot({ ...closed, step: stages.length - 1 });
  const last = step === steps.length - 1;
  const advance = () => {
    if (last) (onStart ?? onClose)();
    else if (step !== 2 || valid) go(step + 1);
  };
  useEffect(() => { heading.current?.focus(); }, [step]);

  return <section className="tour" aria-label="סיור מודרך" onKeyDown={event => {
    if (event.key === 'Escape') onClose();
  }}>
    <header className="tour-top">
      <span>שלב {step + 1} מתוך {steps.length} · נתוני דוגמה</span>
      <Button onClick={onClose}>יציאה מהסיור</Button>
    </header>
    <div className="tour-progress" aria-hidden="true">
      {steps.map(([title], i) => <span key={title} data-filled={i <= step} />)}
    </div>
    <div className="tour-body">
      <div className="tour-copy">
        <h1 tabIndex={-1} ref={heading}>{steps[step][0]}</h1>
        <p>{steps[step][1]}</p>
      </div>
      <div className="tour-example" key={step}>
        {step === 0 && <>
          <div className="tour-line"><b>מלאי הבר</b><span>פתיחה · <bdi dir="ltr">{formatDateTime(lemon.opened)}</bdi></span></div>
          <div className="tour-line"><strong>{lemon.name}</strong><b>{lemon.ml} מ״ל</b></div>
          <Button variant="contained" className="tour-target" onClick={advance}><Add /> פתיחת פריט</Button>
        </>}
        {step === 1 && <>
          <OpeningLabel />
          <Button className="tour-target" variant="outlined" onClick={advance}>נגמר / נזרק</Button>
        </>}
        {step === 2 && <>
          <div className="tour-line"><strong>{lemon.name}</strong><span>{lemon.ml} מ״ל</span></div>
          <div className="tour-choice" role="group" aria-label="מה קרה לפריט?">
            <Button aria-pressed={finished} onClick={() => finish(true)}>נגמר</Button>
            <Button aria-pressed={!finished} onClick={() => finish(false)}>נזרק</Button>
          </div>
          {finished ? <p role="status">השתמשנו בכל הכמות. הפחת הוא 0 מ״ל.</p> :
            <label className="tour-input">כמות שנזרקה (מ״ל)
              <input dir="ltr" inputMode="numeric" value={amount} onChange={event => edit(event.target.value)}
                aria-invalid={!valid} aria-describedby={!valid ? 'amount-error' : undefined} />
            </label>}
          {!valid && <span id="amount-error" role="alert">הזינו מספר שלם בין 1 ל־{lemon.ml}.</span>}
          <Button className="tour-target" variant="outlined" disabled={!valid} onClick={advance}>
            {finished ? 'סמן כנגמר' : 'סמן כנזרק'}
          </Button>
        </>}
        {step === 3 && <>
          <div className="tour-line"><b>בדיקת ערב</b><time>{reminder.stage.time}</time></div>
          <p role="status">{lemon.name} · {finished ? 'נגמר' : 'נזרקו ' + ml + ' מ״ל'}</p>
          <div className="tour-line"><strong>{reminder.pending[0].name}</strong><b className="tour-expired">פג תוקף</b></div>
          <Button variant="outlined" className="tour-target" onClick={advance}>מעבר לסיכום המנהל</Button>
        </>}
        {last && <>
          <div className="tour-line"><b>סיכום בוקר למנהל</b><time>{morning.stage.time}</time></div>
          <div className="tour-line"><strong>{morning.pending[0].name}</strong><b className="tour-expired">לטיפול</b></div>
          <div className="tour-line"><span>פחת במשמרת</span><strong>{morning.discarded[0]?.discardedMl ?? 0} מ״ל</strong></div>
        </>}
      </div>
      <div className="tour-controls">
        <div className="tour-hint">
          {!last && <><TouchAppOutlined fontSize="small" /> לחצו על הכפתור המסומן או על ״הבא״.</>}
          {last && (onStart ? 'עכשיו תוכלו לנסות בעצמכם במשמרת חדשה.' : 'הסיור הסתיים. התחברו כדי להתחיל לעבוד.')}
        </div>
        <nav aria-label="מעבר בין שלבי הסיור">
          <Button onClick={step ? () => go(step - 1) : (onStart ?? onClose)}>{step ? 'חזרה' : 'דילוג'}</Button>
          <Button variant="contained" disabled={step === 2 && !valid} onClick={advance}>
            {last ? (onStart ? 'למסך הראשי' : 'לכניסה') : 'הבא'} <ArrowBack fontSize="small" />
          </Button>
        </nav>
      </div>
    </div>
  </section>;
}
