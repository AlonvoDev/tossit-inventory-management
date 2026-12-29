import { useEffect, useRef, useState } from 'react';
import { IconButton, useMediaQuery } from '@mui/material';
import Pause from '@mui/icons-material/Pause';
import PlayArrow from '@mui/icons-material/PlayArrow';
import film from '../../assets/tossit-shift.mp4';
import still from '../../assets/tossit-still.webp';
import './shiftFilm.css';

/** Decorative background only. All instructions are also available in the interactive guide. */
export function ShiftFilm() {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)', { noSsr: true });
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (reduce && video.current && !video.current.paused) video.current.pause();
  }, [reduce]);

  function toggle() {
    const player = video.current;
    if (!player) return;
    if (playing) player.pause();
    else void player.play().catch(() => setPlaying(false));
  }
  return <div className="entry-film">
    {failed ? <img alt="" src={still} /> :
      <video ref={video} poster={still} aria-hidden="true" tabIndex={-1}
        src={film} preload="none" autoPlay={!reduce} muted loop playsInline
        onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />}
    {!failed && <IconButton className="film-control" type="button" onClick={toggle}
      aria-label={playing ? 'עצירת סרטון הרקע' : 'הפעלת סרטון הרקע'}>
      {playing ? <Pause /> : <PlayArrow />}
    </IconButton>}
  </div>;
}
