// Split fixed overhead vs shading/geometry cost: sky-only view vs normal view.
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
const stats = await page.evaluate(() => {
  const r = window.__debug.renderer;
  return { programs: r.info.programs?.length, memory: r.info.memory, geometries: r.info.memory?.geometries, textures: r.info.memory?.textures };
});
console.log('renderer info:', JSON.stringify(stats));
const sample = async (label) => {
  await page.evaluate(() => { window.__cpu = []; const o = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => o((t) => { const t0 = performance.now(); cb(t); window.__cpu.push(performance.now() - t0); }); });
  await new Promise(r => setTimeout(r, 4000));
  const cpu = await page.evaluate(() => { const a = window.__cpu.slice(-8); return { n: a.length, avg: (a.reduce((s,v)=>s+v,0)/(a.length||1)).toFixed(1), min: Math.min(...a).toFixed(1), max: Math.max(...a).toFixed(1) }; });
  console.log(label, '→ cpu frame ms:', JSON.stringify(cpu));
};
await sample('normal view');
// aim camera straight up at the sky (near-zero draw)
await page.evaluate(() => {
  const { camera, controls } = window.__debug;
  controls.enabled = false;
  camera.position.set(90.3, 200, 8.9);
  camera.lookAt(90.3, 500, 8.9);
});
await sample('sky-only view');
// aim at the karting building only (dense tris, no ground)
await page.evaluate(() => {
  const { camera } = window.__debug;
  camera.position.set(150, 30, -150);
  camera.lookAt(185, 20, -250);
});
await sample('building view');
await browser.close();
