import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { mkdirSync } from 'node:fs';

const base = 'http://127.0.0.1:3217';
const offline = pathToFileURL('dist/ProofGate.html').href;
const server = spawn(process.execPath, ['.next/standalone/server.js'], {
  env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: '3217' },
  stdio: 'inherit',
});
let browser;
try {
  let healthy = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base + '/api/health')).ok) {
        healthy = true;
        break;
      }
    } catch {}
    await pause(250);
  }
  assert.ok(healthy, 'server did not start');
  const endpoint = base + '/api/center';
  assert.equal((await fetch(endpoint)).status, 405);
  const post = (fields) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
  assert.equal((await post({ mode: 'github', number: '../other' })).status, 400);
  assert.equal(
    (await post({ mode: 'demo', scenario: 'unsafe', choice: 'approve', assist: true })).status,
    403,
  );
  const attempt = await post({
    mode: 'demo',
    scenario: 'unsafe',
    choice: 'approve',
    outcome: 'Allowed',
    report: { risk: 'Low' },
  });
  assert.equal((await attempt.json()).result.outcome, 'Blocked');
  mkdirSync('dist', { recursive: true });
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  for (const [name, url, width] of [
    ['desktop', base, 1440],
    ['mobile', base, 390],
    ['offline', offline, 1280],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 980 }, reducedMotion: 'reduce' });
    const errors = [];
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(error.message));
    if (name === 'offline')
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) errors.push('Unexpected network request');
      });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor();
    const checkWidth = async () =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Unexpected overflow at ' + width,
      );
    const choose = async (s) => {
      if (width < 966) await button('Menu').click();
      await button(s).click();
    };
    await page.goto(url, { waitUntil: 'networkidle' });
    await heading('Release blocked');
    await checkWidth();
    await page.screenshot({ path: 'dist/' + name + '.png', fullPage: true });
    await button('Approve').click();
    await button('Approved').waitFor();
    await heading('Release blocked');
    await button('Apply fix').click();
    await heading('Awaiting approval');
    await button('Request changes').click();
    await heading('Release blocked');
    await button('Approve').click();
    await heading('Release allowed');
    await checkWidth();
    await button('View execution trace').click();
    await heading('Execution trace');
    const downloaded = page.waitForEvent('download');
    await button('Export JSON').click();
    assert.match((await downloaded).suggestedFilename(), /^proofgate-.*\.json$/);
    await button('Load example trace').click();
    await page.getByText('5 events · 1 denied · Gateway demo').waitFor();
    await button('Clear trace').click();
    await page.getByLabel('Gateway audit JSON').setInputFiles('dist/gateway-audit.json');
    await page.getByText('5 events · 1 denied · Local file').waitFor();
    await checkWidth();
    await choose('Run history');
    await heading('Demo evaluations');
    await choose('Altered evidence');
    await heading('Release blocked');
    await choose('Documentation');
    await heading('Release allowed');
    await button('GitHub').click();
    await heading('Pull requests');
    if (name === 'offline') await page.getByText(/offline replay contains/).waitFor();
    else {
      await page.route('**/api/center', (route) => route.fulfill({ json: { pulls: [] } }));
      await button('List open PRs').click();
      await page.getByText(/No same-repository PRs/).waitFor();
    }
    await checkWidth();
    assert.deepEqual(errors, []);
    console.log('Passed:', name);
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
