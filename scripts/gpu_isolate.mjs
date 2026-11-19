// Isolate GPU frame cost: backend choice, env map, fill rate.
import puppeteer from 'puppeteer-core';
const [,, url = 'http://localhost:5173/?debug=1', angle = 'gl-egl', mode = 'baseline'] = process.argv;
const res = { width: 1280, height: 720 };
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=' + angle, '--window-size=' + res.width + ',' + res.height],
  defaultViewport: res,
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined && window.__debug.renderer !== undefined', { timeout: 90000 });
if (mode === 'noenv') {
  await page.evaluate(() => {
    const { scene } = window.__debug;
    scene.environment = null;
    scene.traverse(o => { if (o.isMesh) { const m = o.material; (Array.isArray(m) ? m : [m]).forEach(mm => mm && (mm.needsUpdate = true)); } });
  });
  console.log('environment map disabled');
} else if (mode === 'flat') {
  // replace all materials with MeshBasicMaterial — isolates shading cost vs geometry
  await page.evaluate(() => {
    const THREE_COLOR = null;
    const { scene } = window.__debug;
    const keep = new Set(['Interior']);
    scene.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material; const arr = Array.isArray(m) ? m : [m];
      const flat = new (arr[0].constructor === Object ? Object : Object)(); // placeholder, replaced below
    });
  });
  console.log('(flat mode not implemented)');
}
await page.evaluate(() => {
  window.__cpu = [];
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => origRaf((t) => {
    const t0 = performance.now(); cb(t); window.__cpu.push(performance.now() - t0);
  });
});
await new Promise(r => setTimeout(r, 6000));
const cpu = await page.evaluate(() => { const a = window.__cpu.slice(-30); const avg = a.reduce((s,v)=>s+v,0)/(a.length||1); return { n: a.length, avg: avg.toFixed(1), min: Math.min(...a).toFixed(1), max: Math.max(...a).toFixed(1) }; });
console.log(angle, mode, '→ cpu frame ms:', JSON.stringify(cpu));
await browser.close();
