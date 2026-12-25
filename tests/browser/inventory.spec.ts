import { randomUUID } from 'node:crypto';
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
test.afterAll(async () => {
  if(apiServer)await new Promise<void>((resolve,reject)=>apiServer.close(error=>error?reject(error):resolve()));
  for(const uid of createdEmployees){await db.doc(`users/${uid}`).delete();await getAuth(app).deleteUser(uid);}
  for (const account of accounts) {
    for (const doc of (await db.collection('items').where('businessId', '==', account.businessId).get()).docs) await doc.ref.delete();
    await db.doc(`products/${account.productId}`).delete(); await db.doc(`users/${account.uid}`).delete(); await getAuth(app).deleteUser(account.uid);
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
