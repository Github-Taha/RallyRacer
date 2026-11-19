import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', m => console.log('[console]', m.text().slice(0, 150)));
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5174/?debug=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 90000 });
const res = await page.evaluate(() => {
  const { camera, scene } = window.__debug;
  const THREE_ray = null;
  // build a ray from camera forward using vector math on scene objects via intersectObjects
  const origin = camera.position.clone();
  const dir = new (origin.constructor)();
  // camera.getWorldDirection returns Vector3 — use it
  camera.getWorldDirection(dir);
  return { origin: origin.toArray().map(v => +v.toFixed(2)), dir: dir.toArray().map(v => +v.toFixed(3)), far: camera.far, fogNear: scene.fog?.near, fogFar: scene.fog?.far, fogColor: scene.fog?.color?.getHexString(), bg: scene.background?.getHexString?.() };
});
console.log(JSON.stringify(res, null, 1));
// find what the camera is staring at: place a marker ray and intersect
const hit = await page.evaluate(() => {
  const { camera, scene } = window.__debug;
  const origin = camera.position.clone();
  const dir = new (origin.constructor)();
  camera.getWorldDirection(dir);
  const far = 750;
  const to = origin.clone().addScaledVector(dir, far);
  // manual: test big meshes only (giants) for speed
  const candidates = [];
  scene.traverse(o => { if (o.isMesh) candidates.push(o); });
  return candidates.length + ' meshes in scene';
});
console.log(hit);
await browser.close();
