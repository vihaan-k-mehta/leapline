// End-to-end flows for Leapline. Run: node e2e.mjs  (serves ../ on :8765)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const server = spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const BASE = 'http://127.0.0.1:8765/';
const shots = path.join(here, 'shots');
let failures = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failures++; };

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('INFO:') && errors.push(m.text()));
page.on('dialog', (d) => d.accept());

try {
  // F04 onboarding
  await page.goto(BASE);
  await page.screenshot({ path: `${shots}/S01-welcome.png`, fullPage: true });
  await page.getByRole('button', { name: 'Set up my plan' }).click();
  await page.getByLabel('First name (optional)').fill('Sam');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/^Height/).fill('70');
  await page.getByRole('button', { name: 'Estimate from height' }).click();
  ok(Math.abs(parseFloat(await page.getByLabel(/^Standing reach/).inputValue()) - 93.1) < 0.2, 'reach estimate from height (70in -> ~93.1in)');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel(/^Goal vertical/).fill('30');
  await page.screenshot({ path: `${shots}/S02-setup.png`, fullPage: true });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Start training' }).click();
  await page.getByText('Hey Sam.').waitFor();
  ok(true, 'onboarding lands on Home');
  await page.screenshot({ path: `${shots}/S03-home-empty.png`, fullPage: true });

  // F01 measure (240 fps file, real speed) with auto-detect
  async function measure(file, speed, expectCm, label, auto = true) {
    await page.getByRole('button', { name: 'Measure', exact: true }).click();
    await page.locator('#vid').setInputFiles(path.join(here, file));
    await page.waitForFunction(() => /fps file|assuming/.test(document.querySelector('#fpsl')?.textContent || ''), null, { timeout: 15000 });
    console.log('      fps label:', await page.locator('#fpsl').textContent());
    if (speed) await page.locator('#speed').selectOption(speed);
    if (auto) {
      await page.getByRole('button', { name: /Find takeoff/ }).click();
      await page.waitForFunction(() => !document.querySelector('#auto').disabled, null, { timeout: 120000 });
      const err = await page.locator('#merr').textContent();
      ok(!err, `${label}: auto-detect found the jump ${err ? '(' + err + ')' : ''}`);
      console.log('      marks:', await page.locator('#mtv').textContent(), '→', await page.locator('#mlv').textContent());
    }
    await page.screenshot({ path: `${shots}/S05-mark-${label}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Get my vertical' }).click();
    await page.locator('.big').waitFor();
    const txt = await page.locator('.big').textContent();
    const inches = parseFloat(txt);
    const cm = inches * 2.54;
    ok(Math.abs(cm - expectCm) < 2.5, `${label}: vertical ${cm.toFixed(1)} cm vs true ${expectCm} cm`);
    await page.screenshot({ path: `${shots}/S06-result-${label}.png`, fullPage: true });
    return cm;
  }
  await measure('jump240.mp4', '1', 44.13, '240fps');
  await page.getByRole('button', { name: 'Done' }).click();
  await measure('jump60.mp4', '1', 24.82, '60fps');
  await page.getByRole('button', { name: 'Done' }).click();
  await measure('slowmo8x.mp4', '0.125', 44.13, 'slowmo8x');
  await page.getByRole('button', { name: 'Done' }).click();
  await measure('real240.mp4', '1', 37.08, 'real240-pose');
  await page.getByRole('button', { name: 'Done' }).click();
  await measure('real_slowmo8x.mp4', '0.125', 37.08, 'real-slowmo8x-pose');
  await page.getByRole('button', { name: 'Done' }).click();
  ok((await page.getByText(/Best standing vertical/).count()) === 1, 'home shows best standing vertical');
  await page.screenshot({ path: `${shots}/S03-home-filled.png`, fullPage: true });

  // Manual marking: invalid order
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  await page.locator('#vid').setInputFiles(path.join(here, 'jump240.mp4'));
  await page.waitForFunction(() => /fps file|assuming/.test(document.querySelector('#fpsl')?.textContent || ''));
  await page.locator('#scrub').fill('500');
  await page.waitForTimeout(300);
  await page.locator('#mt').click();
  await page.locator('#scrub').fill('100');
  await page.waitForTimeout(300);
  await page.locator('#ml').click();
  await page.getByRole('button', { name: 'Get my vertical' }).click();
  ok(/after takeoff/.test(await page.locator('#merr').textContent()), 'landing before takeoff is refused');

  // F02 training with check-in
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  const before = await page.locator('.ex').count();
  await page.getByRole('button', { name: '20 min' }).click();
  const after20 = await page.locator('.ex').count();
  ok(after20 < before, `20-min check-in trims session (${before} → ${after20} exercises)`);
  await page.getByRole('button', { name: 'Yes' }).click();
  ok(/Game soon/.test(await page.content()), 'game-soon switches to primer');
  await page.getByRole('button', { name: 'Pain' }).click();
  ok((await page.getByText('Skip today.').count()) === 1, 'pain holds the plan');
  await page.getByRole('button', { name: 'Normal' }).click();
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await page.locator('[data-k=place] .chip', { hasText: 'Home' }).click();
  await page.screenshot({ path: `${shots}/S07-train.png`, fullPage: true });
  await page.getByRole('button', { name: 'Start session' }).click();
  await page.getByRole('button', { name: 'Warm-up done' }).click();
  await page.getByRole('button', { name: 'Set 1' }).click();
  ok((await page.locator('#clock').count()) === 1, 'tapping a set starts rest timer');
  await page.screenshot({ path: `${shots}/S09-workout.png`, fullPage: true });
  await page.getByRole('button', { name: 'Skip rest' }).click();
  // finish all exercises fast
  for (let i = 0; i < 10; i++) {
    const fin = page.getByRole('button', { name: /^(Next exercise|Finish)/ });
    if (!(await fin.count())) break;
    await fin.click();
  }
  await page.getByRole('button', { name: 'Save' }).click();
  ok((await page.getByText('1 of 3 sessions done').count()) === 1, 'session counted on Home');

  // F03 progress
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  ok((await page.locator('svg.chart').count()) === 1, 'progress chart renders');
  await page.getByRole('button', { name: 'Exclude' }).first().click();
  ok((await page.getByRole('button', { name: 'Count' }).count()) === 1, 'exclude toggles jump');
  await page.screenshot({ path: `${shots}/S10-progress.png`, fullPage: true });

  // Settings: units + persistence
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Centimetres' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  ok((await page.getByText(/best \(cm\)/).count()) === 1, 'units switch to cm and persist across reload');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.screenshot({ path: `${shots}/S12-settings.png`, fullPage: true });
  await page.getByRole('button', { name: 'Delete all data' }).click();
  ok((await page.getByRole('button', { name: 'Set up my plan' }).count()) === 1, 'delete all data returns to welcome');

  ok(errors.length === 0, `no console errors ${errors.length ? JSON.stringify(errors) : ''}`);
} catch (e) {
  console.log('FAIL  crashed:', e.message);
  await page.screenshot({ path: `${shots}/crash.png`, fullPage: true });
  failures++;
} finally {
  await browser.close();
  server.kill();
  console.log(failures ? `\n${failures} failing` : '\nall passing');
  process.exit(failures ? 1 : 0);
}
