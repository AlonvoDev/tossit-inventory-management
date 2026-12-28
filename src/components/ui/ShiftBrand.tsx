import type { ReactNode } from 'react';
import icon from '../../assets/tossit-favicon.png';
import './shiftBrand.css';

export function ShiftHeader({ children }: { children: ReactNode }) {
  return <header className="shift-header">
    <span dir="ltr" className="shift-brand"><img alt="" src={icon} width="31" height="31" />TossIt</span>
    {children}
  </header>;
}

/** The bottle and citrus clock refer to the bar's first expiry check. */
export function ShiftCover({ children }: { children: ReactNode }) {
  return <div className="shift-cover">
    <div className="shift-intro">{children}</div>
    <svg className="shift-print" aria-hidden="true" viewBox="0 0 420 340" fill="none">
      <rect width="420" height="340" fill="#084c40" />
      <g stroke="#488777" strokeWidth="1">
        {[70, 105, 140, 175, 210, 245, 280].map(y => <path key={y} d={`M0 ${y}h420`} />)}
      </g>
      <ellipse fill="#062e29" cx="208" cy="291" rx="164" ry="15" />
      <path fill="#67b997" d="M225 65h59v40c1 19 39 15 39 53v116q0 17-17 17H204q-17 0-17-17V158c0-38 37-34 38-53z"/>
      <path fill="#d5edce" d="M232 79h7v24c0 25-38 22-38 57h-6c0-36 37-36 37-57z"/>
      <path fill="#f6da52" d="M194 163q32-14 64-6t58-1v116q0 12-12 12h-98q-12 0-12-12z"/>
      <rect x="219" y="42" width="71" height="30" rx="6" fill="#eaf0d8" />
      <path stroke="#084c40" strokeWidth="2" strokeDasharray="2 5" d="M226 48h58" transform="translate(0 8)"/>
      <path fill="#fcf8e9" d="M184 173h141v85H184z"/>
      <g fill="#114537" fontFamily="Assistant Variable, sans-serif" fontWeight="800" textAnchor="middle">
        <text x="255" y="199" fontSize="21">מיץ לימון</text>
        <path d="M198 208h113v1H198z" />
        <text x="255" y="238" fontSize="24" direction="ltr">27.12</text>
      </g>
      <path d="M163 188Q87 184 83 109q76 0 80 79" fill="#80d3a1" />
      <path d="M161 193q-5-58 46-86 7 66-46 86" fill="#b5e4ae"/>
      <path d="m162 188-55-55m55 55 31-53" stroke="#084c40" strokeWidth="3" />
      <g transform="translate(123 226)">
        <circle r="70" fill="#ffdc46"/>
        <circle r="61" fill="#ffec84" stroke="#fff8db" strokeWidth="7"/>
        {Array.from({ length: 12 }, (_, i) => <path key={i} transform={`rotate(${30*i})`} d="M0 -58v11" stroke="#084c40" strokeWidth="3" />)}
        <path d="M0-39V0L-16-27" stroke="#084c40" strokeWidth="6" strokeLinecap="round"/>
        <circle r="6" fill="#084c40" />
      </g>
    </svg>
  </div>;
}
