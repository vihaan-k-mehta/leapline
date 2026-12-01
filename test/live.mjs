// Live-test e2e: Chrome's fake webcam plays a synthetic scene with a known flight time.
// Run: node live.mjs   (needs cam_standing.y4m / cam_approach.y4m from make_scene.py)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const server = spawn('python3', ['-m', 'http.server', '8768', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
let failures = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failures++; };

async function run(mode, file, trueCm) {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.join(here, file)}`, '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('DBG')) console.log('      console:', m.text().slice(0, 300)); });
  await page.goto('http://127.0.0.1:8768/');
  await page.evaluate((m) => localStorage.setItem('leapline.v1', JSON.stringify({
    profile: { name: '', sport: 'basketball', units: 'cm', heightCm: 168, reachCm: 233, goalCm: 60, days: 3, weeks: 12, place: 'gym', start: Date.now(), mode: m },
    jumps: [], sessions: [], pain: [], milestones: [],
  })), mode);
  await page.reload();
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  await page.getByRole('button', { name: 'Start live test' }).click();
  const seen = new Set();
  const t0 = Date.now();
  let shot = false;
  while (Date.now() - t0 < 90000) {
    const { h1, st, big } = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent || '', st: document.querySelector('#lstat')?.textContent || null, big: document.querySelector('#lbig')?.textContent || '' }));
    if (/personal best|Jump measured/.test(h1)) break;
    if (st && !seen.has(st)) { seen.add(st); console.log(`      [${((Date.now() - t0) / 1000).toFixed(1)}s] ${st}`); }
    if (!shot && /JUMP|GO/.test(big)) {
      await page.screenshot({ path: `${here}/shots/S14-live-${mode}.png` }); shot = true;
    }
    if (st && /Couldn|Didn't|wrong|blocked|Could not/.test(st)) break;
    await page.waitForTimeout(100);
  }
  const big = await page.locator('.big').first().textContent().catch(() => null);
  await page.waitForTimeout(1200); // let the count-up finish
  const val = parseFloat(await page.locator('#count').textContent().catch(() => 'NaN'));
  ok(!isNaN(val), `${mode}: live test produced a result ${big == null ? '' : ''}`);
  if (!isNaN(val)) {
    ok(Math.abs(val - trueCm) < 3, `${mode}: ${val} cm vs true ${trueCm} cm`);
    ok((await page.locator('.phases figure').count()) === 4, `${mode}: load / takeoff / peak / landing frames shown`);
    console.log('      phases:', (await page.locator('.phases figcaption').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim()).join(' | '));
    await page.screenshot({ path: `${here}/shots/S15-live-result-${mode}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    const other = mode === 'standing' ? 'Approach' : 'Standing';
    ok((await page.locator('.list li').count()) === 1, `${mode}: jump listed under its own type`);
    await page.getByRole('button', { name: other, exact: true }).click();
    ok((await page.getByText(/jumps yet/).count()) >= 1, `${mode}: other type (${other}) stays separate`);
  }
  ok(errors.length === 0, `${mode}: no page errors ${errors.join('; ')}`);
  await browser.close();
}

try {
  // CASES="standing:file:trueCm,..." overrides the default set
  const cases = (process.env.CASES || 'standing:real_standing30.y4m:37.08,standing:real_standing60.y4m:37.08,runup:real_approach30.y4m:47.12')
    .split(',').map((c) => c.split(':'));
  for (const [m, f, cm] of cases) { console.log(`== ${m} ${f}`); await run(m, f, +cm); }
} catch (e) { console.log('FAIL  crashed:', e.message); failures++; }
server.kill();
console.log(failures ? `\n${failures} failing` : '\nall passing');
process.exit(failures ? 1 : 0);
