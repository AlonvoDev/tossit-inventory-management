// Smoke test for the built portfolio walkthrough (synthetic data, loopback only).
// Usage: node scripts/check-portfolio-demo.mjs demo/dist
// E2E_CHROMIUM_PATH optionally selects a preinstalled Chromium, as in playwright.config.ts.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp4': 'video/mp4' };
const expect = baseExpect.configure({ timeout: 10_000 });

if (!process.argv[2]) {
  console.error('Usage: node scripts/check-portfolio-demo.mjs <built demo directory>');
  process.exit(2);
}
const root = resolve(process.argv[2]);
await readFile(resolve(root, 'index.html')); // Fail early when the demo was not built.

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(root, `.${path === '/' ? '/index.html' : path}`);
    if (!file.startsWith(root + sep)) throw new Error('outside the demo directory');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

let browser;
try {
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const executablePath = process.env.E2E_CHROMIUM_PATH || undefined;
  browser = await chromium.launch({ executablePath });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block',
  });

  // Requests stopped by the page's own CSP never reach the route, but are logged as console errors.
  const problems = [];
  await context.route(url => url.origin !== origin, route => {
    problems.push(`external request: ${route.request().url()}`);
    return route.abort();
  });
  await context.routeWebSocket(/.*/, socket => {
    problems.push(`websocket: ${socket.url()}`);
    return socket.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', error => problems.push(`page error: ${error.message}`));
  page.on('console', message => message.type() === 'error' && problems.push(`console error: ${message.text()}`));

  const button = name => page.getByRole('button', { name });
  const batch = name => page.getByRole('article', { name });
  const checked = async label => {
    const { width, content } = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      content: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    }));
    baseExpect(width, `${label}: phone-width layout`).toBe(390);
    baseExpect(content, `${label}: horizontal overflow`).toBeLessThanOrEqual(width);
    console.log(`ok - ${label}`);
  };

  await page.goto(origin);
  await expect(page.locator('html')).toHaveAttribute('lang', 'he');
  await expect(page.getByRole('main')).toHaveCSS('direction', 'rtl');
  await expect(button(/כניסה כעובד/)).toBeVisible();
  await checked('Hebrew RTL entry screen');

  await expect(page.locator('video[loop][playsinline]')).toHaveCount(1);
  const film = await page.locator('.entry-film').boundingBox();
  const firstButton = await button(/התחלת סיור מודרך/).boundingBox();
  const lastButton = await button(/כניסה כמנהל/).boundingBox();
  baseExpect(film.height, 'film is clearly visible').toBeGreaterThan(350);
  baseExpect(film.y + film.height, 'film stays above the buttons').toBeLessThan(firstButton.y);
  baseExpect(lastButton.y + lastButton.height, 'buttons fit the first screen').toBeLessThanOrEqual(844);
  await checked('entry film leaves the buttons clear');
  await button(/התחלת סיור מודרך/).click();
  await expect(page.locator('video')).toHaveCount(0);
  await button('פתיחת פריט').click();
  await expect(page.getByRole('region', { name: 'תווית פתיחה לדוגמה' })).toBeVisible();
  await button(/^הבא$/).click();
  const quantity = page.getByRole('textbox', { name: /כמות שנזרקה/ });
  await quantity.fill('251');
  await expect(button(/^הבא$/)).toBeDisabled();
  await quantity.fill('42');
  await button('סמן כנזרק').click();
  await button(/מעבר לסיכום המנהל/).click();
  await expect(page.getByText('42 מ״ל', { exact: true })).toBeVisible();
  await checked('interactive cards use the selected waste amount');
  await button('למסך הראשי').click();
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('פג תוקף · 2 לטיפול');
  await button('איפוס הדמו').click();
  await button(/כניסה כעובד/).click();
  await expect(page.getByRole('heading', { name: 'משמרת ערב' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('פג תוקף · 2 לטיפול');
  await expect(batch('מיץ לימון, פג תוקף')).toBeVisible();
  await expect(batch('חלב סויה, פג תוקף')).toBeVisible();
  await checked('staff sees two outstanding batches');

  await button(/נגמר \/ נזרק — מיץ לימון/).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio')).toHaveCount(2);
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'בחר נגמר או נזרק' })).toBeDisabled();
  await checked('expired lemon juice needs an explicit choice');

  await dialog.getByRole('radio', { name: /^נזרק/ }).check();
  await dialog.getByRole('textbox', { name: 'כמות שנזרקה' }).fill('75');
  await checked('discard form');
  await dialog.getByRole('button', { name: 'סמן כנזרק' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('alert')).toHaveText('מיץ לימון · נזרקו 75 מ״ל');

  await button(/לבדיקה הבאה/).click();
  await expect(page.getByRole('time')).toHaveText('23:20');
  await expect(page.getByRole('status')).toHaveText('פג תוקף · 1 לטיפול');
  await expect(batch(/מיץ לימון/)).toHaveCount(0);
  await checked('one exception at the next check');

  await button(/מעבר לסיכום המנהל/).click();
  await expect(page.getByRole('heading', { name: 'סיכום בוקר למנהל' })).toBeVisible();
  await expect(page.getByRole('time')).toHaveText('08:00');
  await expect(page.getByRole('status')).toHaveText('פג תוקף · 1 לטיפול');
  await expect(batch('חלב סויה, פג תוקף')).toBeVisible();
  await expect(page.getByText('נזרקו במשמרת 75 מ״ל', { exact: true })).toBeVisible();
  await checked('08:00 keeps soy milk and 75 ml waste');

  await button('איפוס הדמו').click();
  await button(/כניסה כמנהל/).click();
  await expect(page.getByRole('time')).toHaveText('08:00');
  await expect(page.getByRole('status')).toHaveText('פג תוקף · 2 לטיפול');
  await expect(page.getByRole('heading', { name: 'מלאי הבר (3)' })).toBeVisible();
  await expect(page.getByText('נזרקו במשמרת 0 מ״ל', { exact: true })).toBeVisible();
  await checked('reset restores the original manager totals');

  baseExpect(problems, 'external requests or page errors').toEqual([]);
  console.log('Portfolio walkthrough passed with no external requests.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
