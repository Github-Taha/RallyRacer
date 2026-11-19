// Profile the running app via Chrome DevTools Protocol.
import puppeteer from 'puppeteer-core';

const url = process.argv[2] || 'http://localhost:5174/';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 200)));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('document.getElementById("pct").textContent === "READY"', { timeout: 90000 });
console.log('READY');
await new Promise(r => setTimeout(r, 2000));
for (let i = 0; i < 4; i++) {
  await new Promise(r => setTimeout(r, 1500));
  console.log('HUD FPS:', await page.$eval('#fps', el => el.textContent));
}

// --- CPU profile ---
const client = await page.createCDPSession();
await client.send('Profiler.enable');
await client.send('Profiler.start');
await new Promise(r => setTimeout(r, 3000));
const { profile } = await client.send('Profiler.stop');

// aggregate self time by function
const nodes = new Map(profile.nodes.map(n => [n.id, n]));
const self = new Map();
const samples = profile.samples, deltas = profile.timeDeltas;
for (let i = 0; i < samples.length; i++) {
  self.set(samples[i], (self.get(samples[i]) || 0) + (deltas[i] || 0));
}
const byFn = new Map();
for (const [id, us] of self) {
  const n = nodes.get(id);
  const cf = n?.callFrame;
  const name = (cf?.functionName || '(anonymous)') + ' @ ' + (cf?.url ? cf.url.split('/').pop() + ':' + cf.lineNumber : '');
  byFn.set(name, (byFn.get(name) || 0) + us);
}
const total = [...byFn.values()].reduce((a, b) => a + b, 0);
console.log('total profiled ms:', (total / 1000).toFixed(0));
[...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
  .forEach(([k, v]) => console.log((v / 1000).toFixed(1).padStart(8), 'ms', ((v / total) * 100).toFixed(1).padStart(5) + '%', k));
await browser.close();
