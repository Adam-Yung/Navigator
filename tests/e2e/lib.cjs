'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const fixtures = require('./fixtures.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const EXT = path.join(ROOT, 'dist', 'chromium');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (n) => (n === 10 || n === 0 ? 'Digit0' : `Digit${n}`);

function loadPlaywright() {
  const attempts = [];
  try {
    return require(process.env.PLAYWRIGHT_CORE || require.resolve('playwright-core'));
  } catch (e) {
    attempts.push(e.message.split('\n')[0]);
  }
  console.error(`playwright-core not found. Set PLAYWRIGHT_CORE to its install directory (${attempts.join('; ')}).`);
  process.exit(2);
}

function checkBuild() {
  if (!fs.existsSync(path.join(EXT, 'manifest.json'))) {
    console.error('dist/chromium/manifest.json is missing. Run `npm run build:dev` first.');
    process.exit(2);
  }
}

function startServer() {
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const body = fixtures[p];
    if (body === undefined) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    }),
  );
}

// Fresh profile per test: isolates the stored slot assignments and gives each test a first-run extension state.
async function launch(chromium, { reuseProfile } = {}) {
  const profile = reuseProfile || fs.mkdtempSync(path.join(os.tmpdir(), 'nav-e2e-'));
  const headed = !!process.env.HEADED || !!process.env.E2E_HEADED;
  const opts = {
    headless: !headed,
    viewport: { width: 1280, height: 800 },
    acceptDownloads: false,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  };
  const { CHROME } = process.env;
  if (CHROME) Object.assign(opts, { executablePath: CHROME, ignoreDefaultArgs: ['--disable-extensions'] });
  else if (!headed) opts.channel = 'chromium'; // new headless; the legacy headless shell cannot load extensions
  if (CHROME) opts.args = ['--enable-unsafe-extension-debugging'];
  const ctx = await chromium.launchPersistentContext(profile, opts);
  // Google Chrome itself ignores --load-extension; its debugging protocol loads one into this throwaway profile.
  if (CHROME) await (await ctx.browser().newBrowserCDPSession()).send('Extensions.loadUnpacked', { path: EXT });
  const page = ctx.pages()[0] || (await ctx.newPage());
  return { ctx, page, profile };
}

async function load(page, url, { dismissWelcome = true } = {}) {
  await page.goto(url, { waitUntil: 'load' });
  await sleep(1800); // content script init plus the 1s welcome timer
  if (dismissWelcome) {
    await page.evaluate(() => document.getElementById('navigator-welcome-dismiss')?.click()).catch(() => {});
    await sleep(300);
  }
  await page.bringToFront();
  await warm(page);
  await page.evaluate(() => {
    window.__events.length = 0;
  });
}

// Headful (and sometimes headless) Playwright drops the first key events after navigation or a focus flip.
// Tap Shift until the page has actually seen a keydown.
async function warm(page) {
  for (let i = 0; i < 6; i++) {
    const n = await page.evaluate(() => window.__keys.length);
    await page.keyboard.down('Shift');
    await page.keyboard.up('Shift');
    await sleep(150);
    if ((await page.evaluate(() => window.__keys.length)) > n) return;
  }
}

const events = (page) => page.evaluate(() => window.__events.slice());
// Activation effect only: ignore focus events that merely follow a click on the same element.
const hits = (evs) => evs.filter((e) => !e.ext);

// Press Alt+n and return the id of the activated element ('-' if none). holdMs=0 is the fast chord.
// Retries only when the page never saw the Alt keydown (dropped input), so extension misbehavior is not masked.
async function press(page, n, { holdMs = 350, shift = false } = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.evaluate(() => {
      window.__events.length = 0;
      window.__keys.length = 0;
    });
    await page.keyboard.down('Alt');
    if (shift) await page.keyboard.down('Shift');
    if (holdMs) await sleep(holdMs);
    await page.keyboard.down(key(n));
    await page.keyboard.up(key(n));
    await sleep(60);
    if (shift) await page.keyboard.up('Shift');
    await page.keyboard.up('Alt');
    await sleep(350);
    const seen = await page.evaluate(() => window.__keys.includes('Alt'));
    if (seen) break;
    await sleep(300);
  }
  const evs = await events(page);
  const h = hits(evs);
  const first = h.find((e) => e.type === 'click') || h[0];
  return { id: first ? first.id : '-', all: evs };
}

// Opens the Lens (Alt+F), types `text`, then presses `keys`. Returns the activated element's id ('-' if
// none), every recorded event, and the character keys the page itself saw while the Lens was open.
async function lens(page, text, { keys = [] } = {}) {
  await page.evaluate(() => {
    window.__events.length = 0;
    window.__keys.length = 0;
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.keyboard.down('Alt');
    await page.keyboard.press('KeyF');
    await page.keyboard.up('Alt');
    await sleep(250);
    if (await page.evaluate(() => window.__keys.includes('Alt'))) break;
  }
  for (const ch of text) {
    await page.keyboard.press(ch);
    await sleep(40);
  }
  for (const k of keys) {
    await page.keyboard.press(k);
    await sleep(60);
  }
  await sleep(350);
  const evs = await events(page);
  const h = hits(evs);
  const first = h.find((e) => e.type === 'click') || h.find((e) => e.type === 'change') || h[0];
  const leaked = await page.evaluate(() => (window.__leaks || []).splice(0));
  return { id: first ? first.id : '-', all: evs, leaked };
}

module.exports = {
  lens,
  warmup: warm,
  loadPlaywright,
  checkBuild,
  startServer,
  launch,
  load,
  press,
  events,
  hits,
  sleep,
  key,
  ROOT,
  EXT,
};
