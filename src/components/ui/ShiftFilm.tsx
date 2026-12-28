import { useState } from 'react';
import { Button, Dialog, DialogTitle } from '@mui/material';
import PlayCircleOutline from '@mui/icons-material/PlayCircleOutline';
import film from '../../assets/tossit-shift.mp4';
import './shiftFilm.css';

export function ShiftFilm() {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  function play() {
    setFailed(false);
    setOpen(true);
  }

  return <>
    <Button className="film-trigger" type="button" aria-haspopup="dialog"
      startIcon={<PlayCircleOutline />} onClick={play}>
      צפייה בהדגמה · 19 שניות
    </Button>
    <Dialog open={open} onClose={() => setOpen(false)} dir="rtl"
      aria-labelledby="film-title" aria-describedby="film-summary"
      maxWidth={false} slotProps={{ paper: { className: 'film-panel' } }}>
      <div className="film-heading">
        <DialogTitle id="film-title" sx={{ p: 0, fontSize: '1.1rem', fontWeight: 700 }}>
          מעקב תוקף בין משמרות
        </DialogTitle>
        <Button onClick={() => setOpen(false)}>סגירה</Button>
      </div>
      <p id="film-summary" className={failed ? 'film-fallback' : 'film-transcript'}>
        בבר יש שני פריטים שפג תוקפם. העובד רושם שנזרקו 75 מ״ל מיץ לימון.
        בבוקר המנהל רואה שרק חלב הסויה עדיין מחכה לטיפול.
      </p>
      {failed ? <div className="film-fallback">
        <div role="alert">הסרטון לא נטען. בדקו את החיבור ונסו שוב.</div>
        <Button onClick={play}>ניסיון נוסף</Button>
      </div> : open && (
        <video src={film} aria-label="הדגמה ללא קול עם כתוביות בעברית" dir="ltr"
          controls autoPlay muted playsInline onError={() => setFailed(true)} />
      )}
    </Dialog>
  </>;
}
