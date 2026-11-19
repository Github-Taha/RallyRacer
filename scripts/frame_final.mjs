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
const gpu = await page.evaluate(() => {
  const gl = window.__debug.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
});
await page.evaluate(() => {
  window.__cpu = [];
  const o = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => o((t) => { const t0 = performance.now(); cb(t); window.__cpu.push(performance.now() - t0); });
});
await new Promise(r => setTimeout(r, 8000));
const out = await page.evaluate(() => {
  const a = window.__cpu.slice(-20);
  const h = [...a].sort((x, y) => x - y);
  return { n: a.length, avg: (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1), p50: h[Math.floor(h.length / 2)].toFixed(1), min: h[0].toFixed(1), max: h[h.length - 1].toFixed(1), hud: document.getElementById('fps')?.textContent };
});
console.log('GPU:', gpu);
console.log('frame callback ms (last 20):', JSON.stringify(out));
await browser.close();
