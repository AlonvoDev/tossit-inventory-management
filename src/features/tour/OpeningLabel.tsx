import { displayStatus, formatDateTime, formatQuantity, relativeExpiry, STATUS_LABEL } from '../presentation/inventoryDisplay';
import { snapshot, start } from '../../demo/scenario';

export function OpeningLabel() {
  const { pending, now, stage } = snapshot(start('staff'));
  const item = pending[0];
  if (!item) return null;
  const expiry = item.expiryTime.toMillis();
  return <section className="batch-label" aria-label="תווית פתיחה לדוגמה">
    <div className="batch-line batch-band">
      <span>בר · תווית פתיחה</span>
      <span>בדיקת <bdi dir="ltr">{stage.time}</bdi></span>
    </div>
    <div className="batch-line batch-name">
      <h2>{item.name}</h2>
      <span>{formatQuantity(item.ml, 'ml')}</span>
    </div>
    <dl>
      <div><dt>נפתח</dt><dd dir="ltr">{formatDateTime(item.opened)}</dd></div>
      <div><dt>תוקף</dt><dd dir="ltr">{formatDateTime(expiry)}</dd></div>
    </dl>
    <div className="batch-line batch-expiry">
      <strong>{STATUS_LABEL[displayStatus(item, now)]}</strong>
      <span>{relativeExpiry(expiry, now)}</span>
    </div>
  </section>;
}
