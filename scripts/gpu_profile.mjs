import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=gl-egl','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5173/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined && window.__debug.renderer !== undefined', { timeout: 90000 });
const client = await page.createCDPSession();
await client.send('Profiler.enable');
// keep the page busy: force many fixed steps via big dt repeatedly
await client.send('Profiler.start');
await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__debug.vehicle.update(0.05); });
await new Promise(r => setTimeout(r, 500));
const { profile } = await client.send('Profiler.stop');
const nodes = new Map(profile.nodes.map(n => [n.id, n]));
const self = new Map();
for (let i = 0; i < profile.samples.length; i++) {
  self.set(profile.samples[i], (self.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0));
}
const byFn = new Map();
for (const [id, us] of self) {
  const cf = nodes.get(id)?.callFrame;
  const name = (cf?.functionName || '(anonymous)') + ' @ ' + (cf?.url ? cf.url.split('/').pop() + ':' + cf.lineNumber : '');
  byFn.set(name, (byFn.get(name) || 0) + us);
}
const total = [...byFn.values()].reduce((a, b) => a + b, 0);
console.log('total ms:', (total / 1000).toFixed(0));
[...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22)
  .forEach(([k, v]) => console.log((v / 1000).toFixed(1).padStart(8), 'ms', ((v / total) * 100).toFixed(1).padStart(5) + '%', k));
await browser.close();
