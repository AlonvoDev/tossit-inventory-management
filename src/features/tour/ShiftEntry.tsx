import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@mui/material';
import ArrowBack from '@mui/icons-material/ArrowBack';
import TouchAppOutlined from '@mui/icons-material/TouchAppOutlined';
import { ShiftFilm } from '../../components/ui/ShiftFilm';
import { ShiftGuide } from './ShiftGuide';
import './tour.css';

type Props = { children: ReactNode } & ({ demo: true; onStart: () => void } | { demo?: false });

export function ShiftEntry(props: Props) {
  const [guiding, setGuiding] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (!guiding && restore.current) {
      opener.current?.focus();
      restore.current = false;
    }
  }, [guiding]);
  function leave() {
    restore.current = true;
    setGuiding(false);
  }
  if (guiding) return <ShiftGuide onClose={leave} onStart={props.demo ? props.onStart : undefined} />;
  return <div className="shift-entry">
    <ShiftFilm />
    <div className="shift-intro">
      <h1>{props.demo ? 'ממשמרת ערב לסיכום בוקר' : 'כניסה למשמרת'}</h1>
      <p>{props.demo ? 'בחמישה צעדים תראו איך עוקבים אחרי תוקף ופחת בין משמרות.' :
        'בדיקת תוקף, רישום פחת והעברת חריגות למנהל.'}</p>
      <Button type="button" ref={opener} onClick={() => setGuiding(true)}
        variant={props.demo ? 'contained' : 'text'} className={props.demo ? 'tour-start' : 'tour-link'}>
        {props.demo ? <>התחלת סיור מודרך <ArrowBack /></> : <><TouchAppOutlined fontSize="small" /> איך זה עובד?</>}
      </Button>
      {props.children}
    </div>
  </div>;
}
