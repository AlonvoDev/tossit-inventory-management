import type { ReactNode } from 'react';
import icon from '../../assets/tossit-favicon.png';
import './shiftBrand.css';

export function ShiftHeader({ children }: { children: ReactNode }) {
  return <header className="shift-header">
    <span dir="ltr" className="shift-brand"><img alt="" src={icon} width="31" height="31" />TossIt</span>
    {children}
  </header>;
}
