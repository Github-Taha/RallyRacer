// Usage: node scripts/drive_test.mjs [holdKey] [holdMs]
// Holds a key while sampling vehicle state, then screenshots.
import puppeteer from 'puppeteer-core';

const [,, key = 'ArrowUp', ms = '2500'] = process.argv;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader', '--disable-gpu-sandbox'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[console]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'networkidle2', timeout: 90000 });
await page.waitForFunction('window.__debug !== undefined', { timeout: 60000 });

const sample = async (label) => {
  const s = await page.evaluate(() => {
    const ctrl = window.__debug.vehicle;
    const b = ctrl.chassisBody;
    const wheelInfos = ctrl.vehicle.wheelInfos;
    return {
      pos: [b.position.x, b.position.y, b.position.z].map((n) => +n.toFixed(2)),
      vel: [b.velocity.x, b.velocity.y, b.velocity.z].map((n) => +n.toFixed(2)),
      mass: b.mass,
      wheels: wheelInfos.map((w) => ({
        contact: w.isInContact, susp: +w.suspensionLength.toFixed(3),
        force: w.engineForce, slip: w.frictionSlip, skid: +w.skidInfo.toFixed(2),
        rot: +w.rotation.toFixed(2),
      })),
    };
  });
  console.log(label, JSON.stringify(s, null, 1));
};

await sample('before idle  settle');
await new Promise((r) => setTimeout(r, 2500));
await sample('after settle');

await page.keyboard.down(key);
await new Promise((r) => setTimeout(r, Number(ms)));
await sample('while driving');
await page.keyboard.up(key);

await page.screenshot({ path: '/tmp/opencode/drive_debug.png' });
await browser.close();
