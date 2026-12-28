import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import { test, expect, type Page } from '@playwright/test';
const serverRequire = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp, getApps } = serverRequire('firebase-admin/app');
const { getAuth } = serverRequire('firebase-admin/auth');
const { getFirestore, Timestamp } = serverRequire('firebase-admin/firestore');
const projectId = 'demo-tossit-auth';
for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env[name] ?? '')) throw new Error(`Local emulator required: ${name}`);
}
const app = initializeApp({ projectId }, `browser-${randomUUID()}`);
const db = getFirestore(app);
let apiServer: Server;
const createdEmployees: string[]=[];
test.beforeAll(async()=>{
  process.env.TOSSIT_SERVER_EMULATORS='true';process.env.TOSSIT_FIREBASE_PROJECT_ID=projectId;
  const {createHttpHandler}=serverRequire('./lib/hosting/http.js');
  const {hostingServices}=serverRequire('./lib/hosting/services.js');
  const handler=createHttpHandler({...hostingServices(),allowedOrigins:['http://127.0.0.1:4173'],parseTrigger:()=>null});
  apiServer=createServer(async(req,res)=>{
    const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(chunk);
    const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(key,value);
    const response=await handler(new Request('http://127.0.0.1:5001'+req.url,{method:req.method,headers,body:req.method==='OPTIONS'?undefined:Buffer.concat(chunks)}));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
  });
  await new Promise<void>(resolve=>apiServer.listen(5001,'127.0.0.1',resolve));
});
const accounts: { uid: string; email: string; password: string; businessId: string; productId: string; productName: string }[] = [];
async function seed(role = 'staff', department = 'bar') {
  const id = randomUUID(); const fixture = { uid: `e2e-${id}`, email: `e2e-${id}@example.test`, password: `Local-${randomUUID()}`, businessId: `e2e-${id}`, productId: `e2e-product-${id}`, productName: `חלב בדיקה ${id.slice(0, 5)}` };
  await getAuth(app).createUser({ uid: fixture.uid, email: fixture.email, password: fixture.password });
  await db.doc(`users/${fixture.uid}`).set({ uid: fixture.uid, email: fixture.email, fullName: 'משתמש בדיקה', role, department, businessId: fixture.businessId, isActive: true, isOnShift: true, shiftStartedAt: Timestamp.now() });
  await db.doc(`products/${fixture.productId}`).set({ productId: 'P-E2E', name: fixture.productName, businessId: fixture.businessId, area: department, type: 'kg', shelfLifeDays: 1 });
  accounts.push(fixture); return fixture;
}
async function login(page: Page, user: Awaited<ReturnType<typeof seed>>) {
  await page.goto('/login'); await page.locator('#email').fill(user.email); await page.locator('#password').fill(user.password);
  await page.getByRole('button', { name: 'התחבר', exact: true }).click(); await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('button', { name: 'פתיחת פריט', exact: true })).toBeEnabled();
}
async function openForm(page: Page, productName: string) {
  await page.getByRole('button', { name: 'פתיחת פריט', exact: true }).click();
  await page.getByRole('combobox', { name: 'מוצר', exact: true }).click();
  await page.getByRole('option', { name: productName, exact: false }).click();
}
/** Kits sit behind one disclosure below the md breakpoint and in the toolbar above it. */
async function openKit(page: Page, name: string) {
  const kit = page.getByRole('button', { name, exact: true });
  const toggle = page.getByRole('button', { name: 'קיטים', exact: true });
  await expect(kit.or(toggle).first()).toBeVisible();
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await kit.click();
}
test.afterAll(async () => {
  if(apiServer)await new Promise<void>((resolve,reject)=>apiServer.close(error=>error?reject(error):resolve()));
  for(const uid of createdEmployees){await db.doc(`users/${uid}`).delete();await getAuth(app).deleteUser(uid);}
  for (const account of accounts) {
    for (const doc of (await db.collection('items').where('businessId', '==', account.businessId).get()).docs) await doc.ref.delete();
    for (const name of ['products', 'inventoryKits']) for (const doc of (await db.collection(name).where('businessId', '==', account.businessId).get()).docs) await doc.ref.delete();
    await db.doc(`users/${account.uid}`).delete(); await getAuth(app).deleteUser(account.uid);
  }
  await deleteApp(app);
  const hosted=getApps().find((entry: {name:string})=>entry.name==='[DEFAULT]');if(hosted)await deleteApp(hosted);
});
test.beforeEach(async ({ context }) => {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol)) await route.continue();
    else await route.abort(); // This harness must never contact production Firebase or other external services.
  });
  await context.addInitScript(() => {
    if ('Notification' in window) Notification.requestPermission = async () => { sessionStorage.setItem('e2e-permission-requests', String(Number(sessionStorage.getItem('e2e-permission-requests') ?? 0) + 1)); return 'denied'; };
  });
});
test('single worker, no prompt on load and offline deep-link shell', async ({ page, context }) => {
  await page.goto('/login'); await page.evaluate(() => navigator.serviceWorker.ready);
  const registrations = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(registration => ({ scope: registration.scope, script: registration.active?.scriptURL })));
  expect(registrations).toEqual([{ scope: 'http://127.0.0.1:4173/', script: 'http://127.0.0.1:4173/service-worker.js' }]);
  expect(await page.evaluate(() => sessionStorage.getItem('e2e-permission-requests'))).toBeNull();
  await page.reload(); await context.setOffline(true); await page.goto('/admin/users');
  await expect(page.locator('#email')).toBeVisible(); // Signed-out guard still runs after the offline shell loads.
  expect(await page.evaluate(() => sessionStorage.getItem('e2e-permission-requests'))).toBeNull();
});
test('offline opening survives reload, replays once and preserves original catalog values', async ({ page, context }) => {
  const user = await seed(); await login(page, user); await openForm(page, user.productName);
  await page.getByRole('button', { name: 'סגירה', exact: true }).click(); // Warm the account-scoped catalog cache online.
  await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
  await expect(page.getByRole('button', { name: 'פתיחת פריט', exact: true })).toBeEnabled();
  await context.setOffline(true); await openForm(page, user.productName); await page.getByRole('textbox', { name: 'כמות', exact: true }).fill('0.5');
  await page.getByRole('button', { name: 'פתח פריט', exact: true }).click();
  await expect(page.getByText(/נשמר במכשיר/).first()).toBeVisible();
  await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: user.productName, exact: true })).toBeVisible();
  expect((await db.collection('items').where('businessId', '==', user.businessId).get()).size).toBe(0);
  await context.setOffline(false);
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toHaveCount(0);
  await expect.poll(async () => (await db.collection('items').where('businessId', '==', user.businessId).get()).size).toBe(1);
  const item = (await db.collection('items').where('businessId', '==', user.businessId).get()).docs[0].data();
  expect(item).toMatchObject({ productId: user.productId, amount: 0.5, type: 'kg', userId: user.uid });
  expect(item.expiryTime.toMillis() - item.openingTime.toMillis()).toBe(86400000);
  await context.setOffline(true); await page.reload();
  await expect(page.getByRole('heading', { name: user.productName, exact: true })).toBeVisible();
  expect((await db.collection('items').where('businessId', '==', user.businessId).get()).size).toBe(1);
});
test('a staff session cannot enter admin users, including a direct deep link', async ({ page }) => {
  const user = await seed(); await login(page, user); await page.goto('/admin/users');
  await expect(page.getByText(/אין לך הרשאה|אין הרשאה/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /הוסף משתמש/ })).toHaveCount(0);
});
test('logout keeps an offline intent private until the original account returns', async ({ page, context }) => {
  const first = await seed(); const second = await seed();
  await login(page, first); await openForm(page, first.productName); await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await context.setOffline(true); await openForm(page, first.productName); await page.getByRole('textbox', { name: 'כמות', exact: true }).fill('0.5');
  await page.getByRole('button', { name: 'פתח פריט', exact: true }).click();
  await expect(page.getByText(/נשמר במכשיר/).first()).toBeVisible(); await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'פתיחת תפריט', exact: true }).click(); await page.getByText('התנתק', { exact: true }).click();
  await expect(page).toHaveURL(/\/login$/); await context.setOffline(false);
  await login(page, second);
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: first.productName, exact: true })).toHaveCount(0);
  expect((await db.collection('items').where('businessId', '==', first.businessId).get()).size).toBe(0);
  await page.getByRole('button', { name: 'פתיחת תפריט', exact: true }).click(); await page.getByText('התנתק', { exact: true }).click(); await expect(page).toHaveURL(/\/login$/);
  await login(page, first);
  await expect.poll(async () => (await db.collection('items').where('businessId', '==', first.businessId).get()).size).toBe(1);
  expect((await db.collection('items').where('businessId', '==', second.businessId).get()).size).toBe(0);
});

test('admin creates an employee through the configured external callable host',async({page})=>{
  const admin=await seed('admin');await login(page,admin);await page.goto('/admin/users');
  await page.getByRole('button',{name:'הוסף משתמש',exact:true}).click();
  const email=`hosted-browser-${randomUUID()}@example.test`;
  await page.locator('input[name="fullName"]').fill('עובד בדיקת שרת');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill('Hosted-test-password');
  await page.locator('select[name="role"]').selectOption('staff');
  const request=page.waitForResponse(response=>response.url()==='http://127.0.0.1:5001/createEmployee' && response.request().method()==='POST');
  await page.getByRole('button',{name:'צור משתמש',exact:true}).click();
  expect((await request).status()).toBe(200);
  const user=(await db.collection('users').where('email','==',email).get()).docs[0];
  createdEmployees.push(user.id);expect(user.data()).toMatchObject({businessId:admin.businessId,role:'staff',isActive:true});
  expect((await getAuth(app).getUser(user.id)).disabled).toBe(false);
  await expect(page.getByText(admin.email,{exact:true}).first()).toBeVisible();
});

test('inventory actions fit medium widths and closed dates keep their desktop columns', async ({ page }) => {
  const user = await seed('admin');
  const batch = { productId: user.productId, productName: user.productName, type: 'kg', amount: 1,
    businessId: user.businessId, userId: user.uid, area: 'bar', openingTime: Timestamp.fromMillis(Date.now() - 86400000),
    expiryTime: Timestamp.fromMillis(Date.now() + 86400000), isThrown: false, discarded: false, finished: false };
  await db.collection('items').add(batch);
  await db.collection('items').add({ ...batch, productName: 'פריט שנזרק לבדיקת עמודות', isThrown: true, discarded: true,
    discardedQuantity: 0.25, discardReason: 'expired', discardedByName: 'בודק', discardedAt: Timestamp.now() });
  await login(page, user);
  for (const mode of ['בהיר', 'כהה']) {
    await page.getByRole('button', { name: 'נגישות', exact: true }).click();
    await page.getByRole('menuitemradio', { name: mode, exact: true }).click();
    for (const width of [899, 900, 960, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const action = page.getByRole('button', { name: `נגמר / נזרק — ${user.productName}`, exact: true });
      await expect(action).toBeVisible();
      await expect.poll(() => action.evaluate(button => {
        const rect = button.getBoundingClientRect();
        let fits = rect.left >= 0 && rect.right <= innerWidth && rect.height >= 44;
        for (let parent = button.parentElement; parent; parent = parent.parentElement) {
          const style = getComputedStyle(parent);
          if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) {
            const clip = parent.getBoundingClientRect();
            fits &&= rect.left >= clip.left - 1 && rect.right <= clip.right + 1;
          }
        }
        return fits && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })).toBe(true);
    }
    await page.getByRole('tab', { name: /נזרקו/ }).click();
    const row = page.getByRole('article', { name: /פריט שנזרק לבדיקת עמודות/ });
    await expect(row).toHaveAttribute('data-layout', 'table');
    const header = page.getByTestId('inventory-column-header');
    for (const [cell, label] of [['opened', 'נפתח'], ['remaining', 'נותר'], ['expiry', 'תוקף']]) {
      const data = await row.locator(`[data-cell="${cell}"]`).boundingBox();
      const heading = await header.getByText(label, { exact: true }).boundingBox();
      expect(data).not.toBeNull(); expect(heading).not.toBeNull();
      expect(Math.abs(data!.x + data!.width / 2 - heading!.x - heading!.width / 2)).toBeLessThan(2);
    }
    const dates = await row.locator('[data-cell="opened"], [data-cell="expiry"]').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().top));
    expect(Math.abs(dates[0] - dates[1])).toBeLessThan(2);
    await expect(row.getByText(/נזרק:.*0.25/)).toBeVisible();
    await page.getByRole('tab', { name: /^בר$/ }).click();
  }
});

test('staff label persistence matches the build flag and replays v2 once after offline reload', async ({ page, context }) => {
  // This expectation must match the Vite build setting. The exact confirmation button
  // below fails the test if the browser serves a differently configured build.
  const writesLabel = process.env.VITE_DATE_POLICY_V2_ENABLED === 'true';
  const user = await seed();
  await db.doc(`products/${user.productId}`).update({ shelfLifeDays: 5 });
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, user);
  await openForm(page, user.productName);
  await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole('button', { name: 'פתיחת פריט', exact: true })).toBeEnabled();

  // Use an explicit past Jerusalem day, independent of the CI machine's timezone.
  const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const label = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(old);
  const [day, month, year] = label.split('/');
  const nextDay = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + 1));
  const lastUsableDate = { year: nextDay.getUTCFullYear(), month: nextDay.getUTCMonth() + 1, day: nextDay.getUTCDate() };
  const lastLabel = [String(lastUsableDate.day).padStart(2, '0'), String(lastUsableDate.month).padStart(2, '0'), lastUsableDate.year].join('.');
  const items = db.collection('items').where('businessId', '==', user.businessId);

  if (writesLabel) await context.setOffline(true);
  await openForm(page, user.productName);
  await page.getByRole('textbox', { name: 'כמות', exact: true }).fill('0.5');
  await page.getByRole('button', { name: /תאריך מתווית צוות/ }).click();
  for (const [name, text] of [['יום', day], ['חודש', month], ['שנה', year], ['ימי שימוש (+N)', '2']]) {
    await page.getByRole('textbox', { name, exact: true }).fill(text);
  }
  if (writesLabel) {
    // A partial label must not silently queue a legacy opening when the main form is submitted.
    await page.getByRole('button', { name: 'פתח פריט', exact: true }).click();
    await expect(page.getByText('יש לאשר את תאריך התווית או לבטל את הזנתו לפני פתיחת הפריט.', { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'יום', exact: true })).toHaveValue(day);
    await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'שעה', exact: true }).fill('12');
    await page.getByRole('textbox', { name: 'דקות', exact: true }).fill('00');
  }
  await page.getByRole('button', { name: writesLabel ? 'אישור התאריך' : 'אישור טיוטה', exact: true }).click();
  await page.getByRole('button', { name: 'פתח פריט', exact: true }).click();

  if (!writesLabel) {
    await expect(page.getByText(/תאריך התווית לא נשמר עם הפריט/)).toBeVisible();
    const snapshot = await items.get();
    expect(snapshot.size).toBe(1);
    expect(snapshot.docs[0].data()).not.toHaveProperty('lastUsableDate');
    return;
  }

  const pending = page.getByText(/לפי חישוב המכשיר: לשימוש עד סוף/);
  await expect(pending).toContainText(lastLabel);
  await expect(pending).toContainText('עדיין לא נשמר בשרת');
  await page.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toBeVisible();
  expect((await items.get()).size).toBe(0);

  const receipt = page.waitForResponse(response => response.url() === 'http://127.0.0.1:5001/openDatedInventoryItem'
    && response.request().method() === 'POST' && response.ok());
  await context.setOffline(false);
  expect(await (await receipt).json()).toMatchObject({ result: {
    state: 'synced', effectiveExpiry: { version: 2, lastUsableDate, usageDaysLimit: 2, limitingSource: 'staff-days' },
  } });
  await expect(page.getByText('1 ממתינות לשליחה', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: user.productName, exact: true })).toBeVisible();
  const snapshot = await items.get();
  expect(snapshot.size).toBe(1);
  expect(snapshot.docs[0].data()).toMatchObject({ productId: user.productId, amount: 0.5, lastUsableDate });
});

test('shared checklist template supports exact kg and ml, offline reload and one replay per product', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const user = await seed('admin');
  await db.doc(`products/${user.productId}`).update({ shelfLifeDays: 3 });
  const liquidId = `liquid-${user.productId}`;
  await db.doc(`products/${liquidId}`).set({ name: 'מיץ בדיקה', businessId: user.businessId, area: 'bar', type: 'ml', shelfLifeDays: 3 });
  await login(page, user);
  await openKit(page, 'פתיחה בצ׳ק ליסט');
  await page.getByRole('button', { name: 'הרכבת קיט', exact: true }).click();
  await page.getByLabel(user.productName, { exact: true }).check();
  await page.getByLabel('מיץ בדיקה', { exact: true }).check();
  await page.getByLabel(`כמות ${user.productName}`, { exact: true }).fill('450');
  await page.getByLabel('כמות מיץ בדיקה', { exact: true }).fill('250');
  await page.getByRole('button', { name: `הפחת יום ${user.productName}`, exact: true }).click();
  await page.getByRole('button', { name: 'שמור קיט', exact: true }).click();
  await expect(page.getByText('הקיט נשמר. עדיין לא נפתחו מוצרים.')).toBeVisible();
  expect((await db.collection('inventoryKits').where('businessId', '==', user.businessId).get()).size).toBe(1);
  const submit = page.getByRole('button', { name: 'פתח 2 מוצרים', exact: true });
  if (process.env.VITE_DATE_POLICY_V2_ENABLED !== 'true') { await expect(submit).toBeDisabled(); return; }
  await mkdir('docs/ui-review/kits', { recursive: true });
  for (const mode of ['light', 'dark']) {
    if (mode === 'dark') {
      await page.getByRole('button', { name: 'סגירה', exact: true }).click();
      await page.getByRole('button', { name: 'נגישות', exact: true }).click();
      await page.getByRole('menuitemradio', { name: 'כהה', exact: true }).click();
      await openKit(page, 'פתיחה בצ׳ק ליסט');
      await expect(page.getByLabel(`כמות ${user.productName}`, { exact: true })).toHaveValue('450');
    }
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 760 });
      const dialog = page.getByRole('dialog');
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const targets = await dialog.locator('button').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().height));
      expect(targets.every(height => height >= 44)).toBe(true);
      await page.screenshot({ path: `docs/ui-review/kits/opening-${mode}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 760 });
  await page.getByRole('combobox', { name: `יחידת משקל ${user.productName}` }).click();
  await page.getByRole('option', { name: 'ק״ג', exact: true }).click();
  await expect(page.getByLabel(`כמות ${user.productName}`, { exact: true })).toHaveValue('0.45');
  await context.setOffline(true); await submit.click();
  await expect(page.getByText('נשמר במכשיר וממתין לשליחה', { exact: true })).toHaveCount(2);
  await page.reload(); await openKit(page, 'פתיחה בצ׳ק ליסט');
  await expect(page.getByText('נשמר במכשיר וממתין לשליחה', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'המשך / נסה שוב', exact: true }).click();
  expect((await db.collection('items').where('businessId', '==', user.businessId).get()).size).toBe(0);
  await context.setOffline(false);
  await expect(page.getByText('נשמר בשרת', { exact: true })).toHaveCount(2);
  await expect.poll(async () => (await db.collection('items').where('businessId', '==', user.businessId).get()).size).toBe(2);
  const saved = (await db.collection('items').where('businessId', '==', user.businessId).get()).docs.map(doc => doc.data());
  expect(saved).toEqual(expect.arrayContaining([expect.objectContaining({ productId: user.productId, amount: 0.45, type: 'kg', datePolicy: { version: 2, usageDays: 2 } }), expect.objectContaining({ productId: liquidId, amount: 250, type: 'ml' })]));
});

test('daily discard checklist preselects only expired department batches and records exact edited quantities', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const user = await seed('staff'); const now = Date.now();
  const base = { businessId: user.businessId, productName: 'פריט שפג', productId: user.productId, area: 'bar', type: 'kg', amount: 0.5, openingTime: Timestamp.fromMillis(now - 86400000), expiryTime: Timestamp.fromMillis(now - 1000), userId: user.uid, finished: false, discarded: false, isThrown: false };
  const expiredId = `expired-${user.productId}`, freshId = `fresh-${user.productId}`;
  await db.doc(`items/${expiredId}`).set(base);
  await db.doc(`items/${freshId}`).set({ ...base, productName: 'פריט טרי', expiryTime: Timestamp.fromMillis(now + 86400000) });
  await login(page, user); await openKit(page, 'קיט זריקות יומי');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: 'פריט שפג', exact: true })).toBeChecked();
  await expect(dialog.getByText('פריט טרי', { exact: true })).toHaveCount(0);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await dialog.getByLabel('כמות פריט שפג', { exact: true }).fill('450');
  await dialog.getByRole('button', { name: 'אשר זריקה של 1 אצוות', exact: true }).click();
  await expect(dialog.getByText('נשמר בשרת', { exact: true })).toBeVisible();
  expect((await db.doc(`items/${expiredId}`).get()).data()).toMatchObject({ discarded: true, discardedQuantity: 0.45, discardReason: 'expired' });
  expect((await db.doc(`items/${freshId}`).get()).data()).toMatchObject({ discarded: false });
});

test('expired stock needs an explicit choice, and a manager lands on unresolved exceptions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = await seed('manager'); const now = Date.now();
  const base = { businessId: user.businessId, productId: user.productId, area: 'bar', type: 'kg', amount: 0.5, openingTime: Timestamp.fromMillis(now - 2 * 86400000), userId: user.uid, finished: false, discarded: false, isThrown: false };
  const expiredId = `expired-${user.productId}`;
  await db.doc(`items/${expiredId}`).set({ ...base, productName: 'פריט שפג', expiryTime: Timestamp.fromMillis(now - 5 * 3600000) });
  await db.doc(`items/fresh-${user.productId}`).set({ ...base, productName: 'פריט טרי', expiryTime: Timestamp.fromMillis(now + 86400000) });
  await login(page, user);
  await expect(page.getByTestId('exceptions-summary')).toContainText('מחלקת בר: פריט אחד ממתין לטיפול');
  // External requests are blocked. Verify actual Hebrew faces, including the heavy row heading.
  const loadedWeights = await page.evaluate(async () => {
    const weights = [400, 600, 700, 800];
    return Promise.all(weights.map(async weight => {
      const faces = await document.fonts.load(`${weight} 16px "Assistant Variable"`, 'תוקף');
      return faces.some(face => {
        const [min, max = min] = face.weight.split(' ').map(Number);
        return face.status === 'loaded' && min <= weight && weight <= max;
      });
    }));
  });
  expect(loadedWeights).toEqual([true, true, true, true]);
  await page.goto('/admin');
  await expect(page.getByRole('article', { name: 'פריט שפג, פג תוקף' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'פג תוקף (0)' })).toHaveCount(0);
  await page.getByRole('button', { name: 'נגמר / נזרק — פריט שפג', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'בחר נגמר או נזרק', exact: true })).toBeDisabled();
  await expect(dialog.locator('input[type="radio"]:checked')).toHaveCount(0);
  await dialog.getByRole('radio', { name: /^נזרק/ }).check();
  await expect(dialog.getByRole('radio', { name: 'פג תוקף', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'סמן כנזרק', exact: true }).click();
  await expect(page.getByText('"פריט שפג" סומן כנזרק', { exact: true })).toBeVisible();
  await expect(page.getByText('אין פריטים שפג תוקפם וממתינים לטיפול', { exact: true })).toBeFocused();
  expect((await db.doc(`items/${expiredId}`).get()).data()).toMatchObject({ discarded: true, discardedQuantity: 0.5, discardReason: 'expired' });
});

test('closing an item far down a long list keeps the result on screen and focus on the next row', async ({ page }) => {
  const user = await seed(); const now = Date.now(); const batch = db.batch();
  for (let i = 10; i < 40; i++) batch.set(db.doc(`items/long-${i}-${user.productId}`), { businessId: user.businessId, productId: user.productId, productName: `פריט ${i}`, area: 'bar', type: 'units', amount: 1, openingTime: Timestamp.fromMillis(now - 3600000), expiryTime: Timestamp.fromMillis(now + i * 86400000), userId: user.uid, finished: false, discarded: false, isThrown: false });
  await batch.commit(); await login(page, user);
  for (const [width, height, closed, next] of [[390, 844, 30, 31], [1280, 800, 39, 38]]) {
    await page.setViewportSize({ width, height });
    // Wait for each layout so both the card and the table geometry are exercised.
    await expect(page.locator('article').first()).toHaveAttribute('data-layout', width === 1280 ? 'table' : 'stacked');
    await page.getByRole('button', { name: `נגמר / נזרק — פריט ${closed}`, exact: true }).focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'סמן כנגמר', exact: true });
    await confirm.waitFor({ timeout: 12000 }).catch(async error => {
      // Say where the key press went: a trace is not always at hand.
      const state = await page.evaluate(() => ({ focus: document.activeElement?.outerHTML.slice(0, 160), rows: document.querySelectorAll('article').length, layout: document.querySelector('article')?.getAttribute('data-layout'), text: document.body.innerText.slice(0, 200) }));
      throw new Error(`Dialog did not open at ${width}px: ${JSON.stringify(state)}`, { cause: error });
    });
    await confirm.press('Enter');
    const notice = page.getByText(`"פריט ${closed}" סומן כנגמר`, { exact: true });
    const button = page.getByRole('button', { name: `נגמר / נזרק — פריט ${next}`, exact: true });
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(button).toBeFocused();
    const top = (await page.locator('.MuiSnackbar-root').filter({ has: notice }).boundingBox())!.y;
    const target = (await button.boundingBox())!;
    expect(target.y + target.height).toBeLessThanOrEqual(top);
  }
});

test('an unvisited screen still opens when its files become unreachable after sign-in, without a service worker', async ({ browser }) => {
  const user = await seed('manager');
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4173', locale: 'he-IL', serviceWorkers: 'block' });
  try {
    let assetsReachable = true;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const local = ['127.0.0.1', 'localhost'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol);
      if (!local || (!assetsReachable && url.pathname.startsWith('/assets/'))) await route.abort();
      else await route.continue();
    });
    const page = await context.newPage();
    const requested = new Set<string>(), finished = new Set<string>();
    page.on('request', request => { if (request.url().includes('/assets/')) requested.add(request.url()); });
    page.on('requestfinished', request => { if (request.url().includes('/assets/')) finished.add(request.url()); });
    await login(page, user);
    // The screen was never opened, yet its file and everything it needs have arrived.
    await expect.poll(() => [...finished].some(url => /AdminPanel-.+\.js$/.test(url)) && requested.size === finished.size).toBe(true);
    assetsReachable = false;
    await page.getByRole('button', { name: 'פתיחת תפריט', exact: true }).click();
    await page.getByRole('menuitem', { name: 'ניהול', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'ניהול', exact: true })).toBeVisible();
  } finally { await context.close(); }
});
