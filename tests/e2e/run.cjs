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

// The Options page of the loaded extension, in its own tab.
async function openOptions(ctx) {
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const options = await ctx.newPage();
  await options.goto(worker.url().replace('background.js', 'options.html'));
  await options.evaluate(() => {
    for (const d of document.querySelectorAll('details')) d.open = true;
  });
  return options;
}
const caps = (options, name) => options.locator(`[data-key="${name}"]`).innerText();
async function record(options, name, combo) {
  await options.click(`[data-key="${name}"]`);
  await options.keyboard.press(combo);
}
async function backTo(page) {
  await L.sleep(300);
  await page.bringToFront();
  await L.warmup(page);
  await page.evaluate(() => {
    window.__events.length = 0;
  });
}
// Holds the modifiers, taps the key, and returns the activated element's id ('-' if none).
async function chord(page, mods, key, after = []) {
  await page.evaluate(() => {
    window.__events.length = 0;
  });
  for (const m of mods) await page.keyboard.down(m);
  await page.keyboard.press(key);
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
  await L.sleep(250);
  for (const k of after) {
    await page.keyboard.press(k);
    await L.sleep(60);
  }
  await L.sleep(350);
  const hit = L.hits(await L.events(page)).find((e) => e.type === 'click');
  return hit ? hit.id : '-';
}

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
  [
    '11 lens: type a name, unique match is picked without a label',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      assert.strictEqual((await L.lens(page, 'ins')).id, '/insights', 'typing "ins" should open Insights');
      assert.strictEqual((await L.lens(page, 'pullr')).id, '/pull-requests', 'typing across words');
    },
  ],
  [
    '12 lens: ambiguous name, Enter takes the first match and the page gets no stray keys',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      const r = await L.lens(page, 's', { keys: ['Enter'] });
      assert.strictEqual(r.id, '/settings', 'first match for "s" in reading order');
      assert.deepStrictEqual(r.leaked, [], `keys reached the page: ${r.leaked}`);
    },
  ],
  [
    '13 lens: finds what the standard focusable set misses, skips what is covered',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      assert.strictEqual((await L.lens(page, 'mil')).id, 'plain-pointer', 'pointer-cursor div');
      assert.strictEqual((await L.lens(page, 'sav')).id, 'saved-views', 'onclick div');
      assert.strictEqual((await L.lens(page, 'inb')).id, 'BUTTON', 'button named only by its icon class');
      assert.strictEqual((await L.lens(page, 'notif', { keys: ['Enter'] })).id, 'Notifications', 'aria-label name');
      // Were the covered link a target, "cov" would be unique to it and click it.
      const covered = await L.lens(page, 'cov');
      assert(!covered.all.some((e) => e.id === '/covered'), 'a link under the sticky header is not a target');
    },
  ],
  [
    '14 lens: restyled checkbox is toggled through its label, Shift keeps the Lens open',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      const r = await L.lens(page, 'markex');
      assert(
        r.all.some((e) => e.type === 'change' && e.id === 'done-1'),
        `checkbox 1 not toggled: ${JSON.stringify(r.all)}`,
      );
    },
  ],
  [
    '15 lens: off-screen target is reachable by name, only on Enter',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      const typed = await L.lens(page, 'pric', { keys: [] });
      assert.strictEqual(typed.id, '-', 'an off-screen match must not fire by itself');
      await page.keyboard.press('Enter');
      await L.sleep(300);
      assert.strictEqual(L.hits(await L.events(page)).find((e) => e.type === 'click')?.id, '/pricing');
      assert((await page.evaluate(() => window.scrollY)) > 200, 'page scrolled to the footer');
    },
  ],
  [
    '16 lens: label-all mode, and labels are the same after a reload',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      // "re" leaves six look-alike Reply links: Enter picks the first, in reading order.
      assert.strictEqual((await L.lens(page, 're', { keys: ['Enter'] })).id, 'reply-0');
      const first = await L.lens(page, '', { keys: ['Space', 'KeyA'] });
      assert.notStrictEqual(first.id, '-', 'label A picked nothing in label-all mode');
      await page.reload({ waitUntil: 'load' });
      await L.sleep(1500);
      await L.warmup(page);
      const again = await L.lens(page, '', { keys: ['Space', 'KeyA'] });
      assert.strictEqual(again.id, first.id, 'label A changed target after reload');
    },
  ],
  [
    '17 lens: opened from a text field, typing goes to the Lens and Escape gives focus back',
    async ({ page, url }) => {
      await L.load(page, url('/lens.html'));
      await page.focus('.search');
      const r = await L.lens(page, 's', { keys: ['Escape'] });
      assert(!r.all.some((e) => e.type === 'click'), 'nothing is picked');
      assert.deepStrictEqual(r.leaked, [], `keys reached the page: ${r.leaked}`);
      const state = await page.evaluate(() => ({
        value: document.querySelector('.search').value,
        focused: document.activeElement === document.querySelector('.search'),
      }));
      assert.deepStrictEqual(state, { value: '', focused: true });
    },
  ],
  [
    '18 quick-pick off: Alt+digit reaches the page and picks nothing, back on it picks again',
    async ({ page, ctx, url }) => {
      const options = await openOptions(ctx);
      const setQuickPick = async (on) => {
        await options.bringToFront();
        await options.setChecked('#quick-pick', on);
        await L.sleep(300);
        await options.reload();
        assert.strictEqual(await options.isChecked('#quick-pick'), on, 'the option was not saved');
        await backTo(page);
      };
      await L.load(page, url('/chatlist.html'));
      await page.evaluate(() => {
        window.__digits = [];
        window.addEventListener('keydown', (e) => {
          if (/^Digit/.test(e.code)) window.__digits.push(e.defaultPrevented);
        });
      });
      const digits = () => page.evaluate(() => window.__digits.splice(0));
      assert.notStrictEqual((await L.press(page, 3)).id, '-', 'on by default: Alt+3 activated nothing');
      assert.deepStrictEqual(await digits(), [], 'on by default: the page saw Alt+3');
      await setQuickPick(false);
      assert.strictEqual((await L.press(page, 3)).id, '-', 'off: Alt+3 activated something');
      assert.deepStrictEqual(await digits(), [false], 'off: Alt+3 was swallowed or default-prevented');
      await setQuickPick(true);
      assert.notStrictEqual((await L.press(page, 3)).id, '-', 'back on: Alt+3 activated nothing');
    },
  ],
  [
    '19 Ctrl layer: Lens and quick-pick move to Ctrl, Alt is left alone, and Alt comes back',
    async ({ page, ctx, url }) => {
      await L.load(page, url('/chatlist.html'));
      const alt3 = (await L.press(page, 3)).id;
      assert.notStrictEqual(alt3, '-', 'Alt+3 activated nothing');
      const options = await openOptions(ctx);
      await options.check('input[name="layer"][value="Ctrl"]');
      assert.match(await caps(options, 'picker'), /(Ctrl|⌃)\s*F/);
      await backTo(page);
      assert.strictEqual(await chord(page, ['Control'], 'Digit3'), alt3, 'Ctrl+3 picks what Alt+3 picked');
      assert.strictEqual((await L.press(page, 3)).id, '-', 'Alt+3 still picks in the Ctrl layer');
      await L.load(page, url('/lens.html'));
      assert.strictEqual(await chord(page, ['Control'], 'KeyF', ['i', 'n', 'b']), 'BUTTON', 'Ctrl+F opens the Lens');
      assert.strictEqual(await chord(page, ['Alt'], 'KeyF', ['i', 'n', 'b']), '-', 'Alt+F still opens the Lens');
      await options.bringToFront();
      await options.check('input[name="layer"][value="Alt"]');
      await backTo(page);
      assert.strictEqual((await L.lens(page, 'inb')).id, 'BUTTON', 'Alt+F is back');
    },
  ],
  [
    '20 remapping: a former fixed key moves, clashes and browser keys are refused, Backspace removes, reset restores',
    async ({ page, ctx, url }) => {
      await L.load(page, url('/chatlist.html'));
      const options = await openOptions(ctx);
      const warning = () => options.innerText('#conflict-warning');
      await record(options, 'quickPick', 'Control+Digit5');
      assert.match(await caps(options, 'quickPick'), /(Ctrl|⌃)\s*1–0/);
      await record(options, 'picker', 'Control+Digit7');
      assert.match(await warning(), /already used by "Quick-pick"/);
      await record(options, 'picker', 'KeyJ');
      assert.match(await warning(), /need Alt, Ctrl or Cmd/);
      await record(options, 'pickerNewTab', 'Backspace');
      assert.match(await caps(options, 'pickerNewTab'), /None/);
      await backTo(page);
      assert.strictEqual((await L.press(page, 3)).id, '-', 'Alt+3 still picks after the move');
      assert.notStrictEqual(await chord(page, ['Control'], 'Digit3'), '-', 'Ctrl+3 activated nothing');
      await options.bringToFront();
      await options.reload();
      assert.match(await caps(options, 'quickPick'), /(Ctrl|⌃)\s*1–0/, 'not saved');
      options.once('dialog', (d) => d.accept());
      await options.click('#btn-reset-keys');
      await backTo(page);
      assert.notStrictEqual((await L.press(page, 3)).id, '-', 'Alt+3 is not back after the reset');
    },
  ],
  [
    '21 Ctrl layer in a text field: paste, undo and select all still belong to the field',
    async ({ page, ctx, url }) => {
      if (process.platform === 'darwin') throw new Skip('copy, paste and undo are Cmd keys on a Mac');
      await L.load(page, url('/text.html'));
      const options = await openOptions(ctx);
      await options.check('input[name="layer"][value="Ctrl"]');
      await backTo(page);
      await page.focus('#field');
      await page.keyboard.type('hello');
      await page.keyboard.press('Control+KeyA');
      await page.keyboard.press('Control+KeyC');
      await page.keyboard.press('Control+KeyV');
      await page.keyboard.press('Control+KeyV');
      assert.strictEqual(await page.inputValue('#field'), 'hellohello', 'select all, copy and paste');
      await page.keyboard.press('Control+KeyZ');
      assert.strictEqual(await page.inputValue('#field'), 'hello', 'undo');
    },
  ],
  [
    '22 mail list: one-line subjects get the numbers, also after a mail was open',
    async ({ page, url }) => {
      await L.load(page, url('/mail.html'));
      const want = Array.from({ length: 9 }, (_, i) => `mail${i}`);
      for (const n of [2, 3, 6, 10]) assert.strictEqual((await L.press(page, n)).id, want[n - 2], `Alt+${n}`);
      await page.evaluate(() => window.showMail(true));
      await L.press(page, 2);
      await page.evaluate(() => window.showMail(false));
      for (const n of [2, 6]) assert.strictEqual((await L.press(page, n)).id, want[n - 2], `Alt+${n} back in the list`);
    },
  ],
  [
    '23 keyboard in a frame from another site: shortcuts reach the page, typing stays in the frame',
    async ({ page, url }) => {
      await L.load(page, url('/mail.html'));
      const frame = page.frames().find((f) => f.url().endsWith('/panel.html'));
      const intoFrame = async () => {
        await frame.click('#blank');
        await L.sleep(400);
        await page.evaluate(() => {
          window.__events.length = 0;
        });
      };
      const picked = async () => (await L.events(page)).find((e) => e.type === 'click')?.id;
      await intoFrame();
      await page.keyboard.press('Alt+Digit3');
      await L.sleep(500);
      assert.strictEqual(await picked(), 'mail1', 'Alt+3 from the frame');

      await intoFrame();
      await page.keyboard.press('Alt+KeyF');
      await L.sleep(400);
      await page.keyboard.type('heidi', { delay: 60 });
      await L.sleep(500);
      assert.strictEqual(await picked(), 'mail7', 'the Lens opened from the frame');

      await intoFrame();
      await frame.click('#field');
      await page.keyboard.type('ab 3');
      assert.strictEqual(await frame.inputValue('#field'), 'ab 3', 'typing');
      assert.strictEqual(await picked(), undefined, 'typing picked something');
    },
  ],
  [
    '24 a panel closed with the keyboard still in it: shortcuts still work',
    async ({ page, url }) => {
      await L.load(page, url('/mail.html'));
      const frame = page.frames().find((f) => f.url().endsWith('/panel.html'));
      await frame.click('#blank');
      await L.sleep(400);
      await page.evaluate(() => {
        window.hidePanel();
        window.__events.length = 0;
      });
      await page.keyboard.press('Alt+Digit4');
      await L.sleep(500);
      assert.strictEqual((await L.events(page)).find((e) => e.type === 'click')?.id, 'mail2');
    },
  ],
];

(async () => {
  L.checkBuild();
  const { chromium } = L.loadPlaywright();
  const { server, base } = await L.startServer();
  const filter = process.argv[2];
  const [shard, shards] = (process.env.SHARD || '0/1').split('/').map(Number);
  let failed = 0;
  const url = (p) => base + p;
  for (const [i, [name, fn]] of cases.entries()) {
    if ((filter && !name.includes(filter)) || i % shards !== shard) continue;
    let h;
    try {
      h = await L.launch(chromium);
      await fn({ page: h.page, ctx: h.ctx, url });
      console.log(`PASS  ${name}`);
    } catch (e) {
      if (e instanceof Skip) console.log(`SKIP  ${name} (${e.message})`);
      else {
        failed++;
        console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 8).join(' | ')}`);
      }
    } finally {
      if (h) await h.ctx.close().catch(() => {});
      if (h) fs.rmSync(h.profile, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  server.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
