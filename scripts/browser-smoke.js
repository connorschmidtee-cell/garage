import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createGarageServer } from './serve.js';
import { buildBackup, checkVehicle, formatMpg } from '../js/calc.js';

const shotDir = '/tmp/garage-smoke';
const profile = `/tmp/garage-chrome-${process.pid}`;
rmSync(shotDir, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
mkdirSync(shotDir, { recursive: true });

const server = createGarageServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}/garage/`;
const debugPort = 9333 + (process.pid % 1000);

const chrome = spawn('google-chrome', [
  '--headless=new',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--no-first-run',
  '--disable-extensions',
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${debugPort}`,
  '--remote-allow-origins=*',
  '--window-size=1280,900',
  origin,
], { stdio: 'ignore' });

const errors = [];
let ws;
let seq = 0;
const pending = new Map();
let loadWaiter = null;

try {
  const target = await waitForTarget(debugPort);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails?.text || 'exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map((arg) => arg.value || arg.description || '').join(' ');
      errors.push(text);
    }
    if (message.method === 'Page.loadEventFired' && loadWaiter) {
      const finish = loadWaiter;
      loadWaiter = null;
      finish();
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await waitForText('Your garage is empty');
  await waitForText('1992 Chevy S-10');
  await waitForText('4.3L V6');
  await shot('01-empty-desktop');
  await assertNoOverflow('empty desktop');

  await clickText('Load starter vehicles');
  await waitForText('2008 Mercury Sable');
  await waitForText('2020 Subaru WRX');
  await shot('02-vehicles');

  await clickText('1992 Chevy S-10', 'a');
  await waitForText('4.3L V6');
  await clickText('Edit', 'a');
  await waitForText('Edit vehicle');
  await setField('odometer', '171000');
  await setField('oil.viscosity', '5W-30');
  await clickText('Save vehicle');
  await waitForText('171,000 mi');
  await waitForText('5W-30');
  await shot('03-vehicle');

  await logFill({ date: '2026-10-01', odometer: '170000', gallons: '15', price: '3.500', full: true });
  await logFill({ date: '2026-11-01', odometer: '170180', gallons: '4', price: '3.500', full: false });
  await logFill({ date: '2026-12-01', odometer: '170400', gallons: '11', price: '3.500', full: true });
  await waitForText('26.7');
  await waitForText(formatMpg(400 / 15));
  await shot('04-fuel');

  await clickText('Service', 'a');
  await clickText('Log service');
  await waitForText('New service');
  await setField('date', '2026-12-10');
  await setField('odometer', '170800');
  await setField('category', 'Oil & Filter');
  await setField('cost', '42.50');
  await setField('partNumbers', 'PF52');
  await setField('dueMileage', '171300');
  await setField('dueDate', '2027-06-01');
  await clickText('Save service');
  await waitForText('Oil & Filter');
  await waitForText('PF52');
  await shot('05-service');

  await clickText('Log service');
  await waitForText('New service');
  await chooseOption('vehicleId', 'Sable');
  await setField('date', '2025-06-01');
  await setField('odometer', '100000');
  await setField('category', 'Brakes');
  await evaluate(`document.querySelector('input[name="diy"][value="no"]').checked = true`);
  await setField('cost', '180');
  await setField('dueDate', '2026-01-01');
  await clickText('Save service');
  await waitForText('Service log');
  await evaluate(`
    (() => {
      const select = document.getElementById('vehicle-filter');
      select.value = 'all';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return select.value;
    })()
  `);
  await waitForText('$180.00');
  await waitForText('SHOP');

  await clickText('Overview', 'a');
  await waitForText('Last 6 months');
  await waitForText('26.7');
  await waitForText('Due in 300 mi');
  await shot('06-dashboard');
  await clickText('All vehicles', 'button');
  await waitForText('Brakes');
  await waitForText('overdue');
  await shot('07-dashboard-all');
  await assertNoOverflow('dashboard desktop');

  await clickText('Data', 'a');
  await waitForText('database named garage');
  await evaluate(`
    URL.createObjectURL = ((original) => function (blob) {
      window.__blob = blob;
      return original.call(URL, blob);
    })(URL.createObjectURL);
  `);
  await clickText('Download JSON');
  const backupText = await evaluate(`window.__blob ? window.__blob.text() : ''`);
  if (!backupText.includes('"app": "garage"') || !backupText.includes('S-10')) {
    throw new Error(`JSON export did not contain the garage backup: ${backupText.slice(0, 180)}`);
  }
  await shot('08-data');

  await evaluate(`
    (() => {
      const select = document.querySelector('[data-theme-select]');
      select.value = 'dark';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return document.documentElement.dataset.resolved;
    })()
  `);
  if (await evaluate(`document.documentElement.dataset.resolved`) !== 'dark') throw new Error('Dark theme did not apply');
  await clickText('Overview', 'a');
  await shot('09-dashboard-dark');
  await evaluate(`
    (() => {
      const select = document.querySelector('[data-theme-select]');
      select.value = 'light';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `);

  await viewport(390, 844, true);
  await shot('10-mobile-dashboard');
  await assertNoOverflow('mobile dashboard');
  await clickText('Vehicles', 'a');
  await shot('11-mobile-vehicles');
  await assertNoOverflow('mobile vehicles');
  await viewport(320, 700, true);
  await assertNoOverflow('narrow vehicles');
  await viewport(1280, 900, false);

  await clickText('Fuel', 'a');
  await evaluate(`document.querySelector('[data-tank="partial"] [data-action="delete"]').click()`);
  await confirmOpen('Delete this fill-up?');
  await waitForText('36.4');
  const stillOld = await evaluate(`document.body.innerText.includes('26.7')`);
  if (stillOld) throw new Error('Old MPG was still on the fuel log after deleting the partial');

  await clickText('Data', 'a');
  const truck = checkVehicle({
    id: 'importtrk',
    year: 1999,
    make: 'Import',
    model: 'Truck',
    engine: 'test',
    odometer: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  if (!truck.ok) throw new Error(truck.errors[0].message);
  const payload = JSON.stringify(buildBackup({ vehicles: [truck.value], services: [], fuel: [] }, new Date('2026-12-18T00:00:00.000Z')));
  const encoded = Buffer.from(payload).toString('base64');
  await evaluate(`
    (() => {
      const input = document.getElementById('import-file');
      const json = atob(${JSON.stringify(encoded)});
      const file = new File([json], 'garage-backup.json', { type: 'application/json' });
      const list = new DataTransfer();
      list.items.add(file);
      input.files = list.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `);
  await confirmOpen('Replace all garage data?');
  await waitForText('Import Truck');
  const gone = await evaluate(`document.body.innerText.includes('S-10')`);
  if (gone) throw new Error('Starter vehicle was still visible after import');
  await shot('12-imported');

  await evaluate(`Promise.race([
    navigator.serviceWorker.ready.then(() => 'ready'),
    new Promise((_, reject) => setTimeout(() => reject(new Error('service worker timeout')), 8000)),
  ])`);
  await reload();
  await waitForText('Import Truck');
  const onlineErrors = errors.splice(0, errors.length);
  if (onlineErrors.length) throw new Error(`Console errors before offline: ${onlineErrors.join(' | ')}`);

  await send('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await reload();
  await waitForText('Import Truck');
  await shot('13-offline');
  console.log('Browser smoke passed');
  console.log(`Screenshots in ${shotDir}`);
} finally {
  try { ws?.close(); } catch { /* already closed */ }
  chrome.kill();
  await new Promise((resolve) => server.close(() => resolve()));
}

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    const details = result.exceptionDetails;
    throw new Error(details.exception?.description || details.text || 'Page evaluation failed');
  }
  return result.result?.value;
}

async function waitForText(text, timeout = 8000) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeout) {
    try {
      const found = await evaluate(`document.body ? document.body.innerText.includes(${JSON.stringify(text)}) : false`);
      if (found) return;
      last = await evaluate(`document.body ? document.body.innerText : ''`);
    } catch { /* the page is still navigating */ }
    await delay(40);
  }
  throw new Error(`Timed out waiting for ${JSON.stringify(text)}\n${last}`);
}

async function clickFirst(labels, selector = 'button, a') {
  for (const label of labels) {
    const clicked = await evaluate(`
      (() => {
        const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.includes(${JSON.stringify(label)}));
        if (!node) return false;
        node.click();
        return true;
      })()
    `);
    if (clicked) return;
  }
  throw new Error(`Could not click ${labels.join(' or ')}\n${await evaluate('document.body.innerText')}`);
}

async function clickText(text, selector = 'button, a') {
  const clicked = await evaluate(`
    (() => {
      const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.includes(${JSON.stringify(text)}));
      if (!node) return false;
      node.click();
      return true;
    })()
  `);
  if (!clicked) throw new Error(`Could not click ${JSON.stringify(text)}\n${await evaluate('document.body.innerText')}`);
}

async function setField(id, value) {
  const ok = await evaluate(`
    (() => {
      const field = document.getElementById(${JSON.stringify(id)});
      if (!field) return false;
      field.value = ${JSON.stringify(value)};
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `);
  if (!ok) throw new Error(`Missing field ${id}`);
}

async function chooseOption(id, label) {
  const ok = await evaluate(`
    (() => {
      const select = document.getElementById(${JSON.stringify(id)});
      const option = [...select.options].find((item) => item.textContent.includes(${JSON.stringify(label)}));
      if (!option) return false;
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `);
  if (!ok) throw new Error(`Missing option ${label}`);
}

async function logFill({ date, odometer, gallons, price, full }) {
  await clickFirst(['Log fill-up', 'Log fuel']);
  await waitForText('New fill-up');
  await setField('date', date);
  await setField('odometer', odometer);
  await setField('gallons', gallons);
  await setField('pricePerGallon', price);
  await evaluate(`document.getElementById('fullTank').checked = ${full ? 'true' : 'false'}`);
  await clickText('Save fill-up');
  await waitForText(date);
}

async function confirmOpen(title) {
  const start = Date.now();
  while (Date.now() - start < 8000) {
    const open = await evaluate(`
      document.getElementById('confirm').open && document.querySelector('[data-title]').textContent.includes(${JSON.stringify(title)})
    `);
    if (open) {
      await evaluate(`document.querySelector('#confirm [data-ok]').click()`);
      return;
    }
    await delay(40);
  }
  throw new Error(`Dialog ${title} did not open\n${await evaluate('document.body.innerText')}`);
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${shotDir}/${name}.png`, Buffer.from(data, 'base64'));
}

async function assertNoOverflow(label) {
  const extra = await evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  if (extra > 1) throw new Error(`${label} overflows by ${extra}px`);
}

async function viewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}

function reload() {
  const loaded = new Promise((resolve) => { loadWaiter = resolve; });
  return send('Page.reload', { ignoreCache: false }).then(() => Promise.race([
    loaded,
    delay(8000).then(() => { throw new Error('Reload timed out'); }),
  ]));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForTarget(debug) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debug}/json/list`);
      if (response.ok) {
        const pages = await response.json();
        const page = pages.find((item) => item.type === 'page' && item.url.includes('/garage/'));
        if (page?.webSocketDebuggerUrl) return page;
      }
    } catch { /* chrome is still booting */ }
    await delay(100);
  }
  throw new Error('Chrome did not open Garage');
}
