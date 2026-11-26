'use strict';
// Quick-pick e2e runner. Usage: node tests/e2e/run.cjs [name-filter]. See README.md.
const assert = require('node:assert');
const fs = require('node:fs');
const L = require('./lib.cjs');

class Skip extends Error {}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const isRow = (id) => /^\/t\/\d+$/.test(id);

async function pressAll(page, nums, opts) {
  const out = {};
  for (const n of nums) out[n] = (await L.press(page, n, opts)).id;
  return out;
}
const needRows = (m, msg) =>
  assert(
    Object.values(m).some(isRow),
    `${msg}: no chat row in these slots (stability would be vacuous): ${JSON.stringify(m)}`,
  );
const same = (a, b, nums, msg) => {
  for (const n of nums) assert.strictEqual(b[n], a[n], `${msg}: Alt+${n} was ${a[n]}, now ${b[n]}`);
};

const cases = [
  [
    '1 chatlist: rows win, no More options, repeat stable',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const first = await pressAll(page, range(1, 10));
      assert(
        !Object.values(first).some((id) => /More options/.test(id)),
        `a More options button was activated: ${JSON.stringify(first)}`,
      );
      const rows = Object.values(first).filter(isRow).length;
      assert(
        rows >= 8,
        `expected Alt+2..9 to reach chat rows (>=8 of 10 slots are rows), got ${rows}: ${JSON.stringify(first)}`,
      );
      for (let i = 0; i < 3; i++)
        assert.strictEqual((await L.press(page, 4)).id, first[4], 'Alt+4 changed between presses');
    },
  ],
  [
    '2 SPA re-render keeps slots',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const nums = [2, 3, 5, 8];
      const before = await pressAll(page, nums);
      needRows(before, 'baseline');
      await page.evaluate(() => window.rerender());
      await L.sleep(300);
      same(before, await pressAll(page, nums), 'after re-render');
    },
  ],
  [
    '3 insertion stability (banner, then new top row)',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const nums = range(1, 7);
      const before = await pressAll(page, nums);
      needRows(before, 'baseline');
      await page.evaluate(() => window.addBanner());
      await L.sleep(300);
      same(before, await pressAll(page, nums), 'after banner insert');
      await page.evaluate(() => window.addTopRow());
      await L.sleep(300);
      same(before, await pressAll(page, nums), 'after top row insert');
    },
  ],
  [
    '4 reorder: bumped row keeps its number',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const before = await pressAll(page, range(1, 9));
      const n0 = Number(Object.keys(before).find((n) => before[n] === '/t/5'));
      assert(n0, `row /t/5 had no slot in Alt+1..9: ${JSON.stringify(before)}`);
      await page.evaluate(() => window.bump(5));
      await L.sleep(300);
      const after = await pressAll(page, range(1, 9));
      assert.strictEqual(after[n0], '/t/5', `Alt+${n0} should still hit /t/5, hit ${after[n0]}`);
      same(before, after, 'after bump');
    },
  ],
  [
    '5 quirks mode: nothing below the viewport',
    async ({ page, url }) => {
      await L.load(page, url('/quirks.html'));
      const ids = await pressAll(page, range(1, 10));
      const bad = Object.values(ids).filter((id) => /footer/.test(id));
      assert.deepStrictEqual(bad, [], `off-screen element activated: ${JSON.stringify(ids)}`);
      assert(
        Object.values(ids).some((id) => id !== '-'),
        `nothing activated at all: ${JSON.stringify(ids)}`,
      );
    },
  ],
  [
    '6 fast chord equals held chord',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const held = (await L.press(page, 3, { holdMs: 400 })).id;
      const fast = (await L.press(page, 3, { holdMs: 0 })).id;
      assert.notStrictEqual(fast, '-', 'fast Alt+3 activated nothing');
      assert.strictEqual(fast, held, 'fast chord target differs from held chord target');
    },
  ],
  [
    '7 text field: Alt+digit still quick-picks (US layout)',
    async ({ page, url }) => {
      await L.load(page, url('/text.html'));
      await page.focus('#field');
      const r = await L.press(page, 2, { holdMs: 0 });
      assert.notStrictEqual(r.id, '-', 'Alt+2 in a text field activated nothing');
      assert.strictEqual(await page.inputValue('#field'), '', 'a character leaked into the field');
    },
  ],
  [
    '8 own UI (welcome tooltip) never a target',
    async ({ page, url }) => {
      await L.load(page, url('/welcome.html'), { dismissWelcome: false });
      if (!(await page.$('#navigator-welcome'))) throw new Skip('welcome tooltip did not appear (showWelcome not set)');
      const evs = [];
      for (const n of range(1, 10)) evs.push(...(await L.press(page, n)).all);
      const own = evs.filter((e) => e.ext);
      assert.deepStrictEqual(own, [], `extension UI was activated: ${JSON.stringify(own)}`);
    },
  ],
  [
    '9 reload keeps slots',
    async ({ page, url }) => {
      await L.load(page, url('/chatlist.html'));
      const nums = range(1, 5);
      const before = await pressAll(page, nums);
      needRows(before, 'baseline');
      await L.load(page, url('/chatlist.html'));
      same(before, await pressAll(page, nums), 'after reload');
    },
  ],
  [
    '10 header-heavy page: some slots land in main',
    async ({ page, url }) => {
      await L.load(page, url('/headerheavy.html'));
      const ids = await pressAll(page, range(1, 10));
      assert(
        Object.values(ids).some((id) => /^\/doc\//.test(id)),
        `no slot reached main content: ${JSON.stringify(ids)}`,
      );
    },
  ],
];

(async () => {
  L.checkBuild();
  const { chromium } = L.loadPlaywright();
  const { server, base } = await L.startServer();
  const filter = process.argv[2];
  let failed = 0;
  const url = (p) => base + p;
  for (const [name, fn] of cases) {
    if (filter && !name.includes(filter)) continue;
    let h;
    try {
      h = await L.launch(chromium);
      await fn({ page: h.page, ctx: h.ctx, url });
      console.log(`PASS  ${name}`);
    } catch (e) {
      if (e instanceof Skip) console.log(`SKIP  ${name} (${e.message})`);
      else {
        failed++;
        console.log(`FAIL  ${name}\n      ${String(e.message).split('\n')[0]}`);
      }
    } finally {
      if (h) await h.ctx.close().catch(() => {});
      if (h) fs.rmSync(h.profile, { recursive: true, force: true });
    }
  }
  server.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
