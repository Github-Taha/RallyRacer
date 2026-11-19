// Usage: node scripts/shot.mjs <url> <outfile> [evalWaitMs] [actions]
// actions: comma-separated, e.g. "click:#btnFirst,key:c,zoom:-600"
import puppeteer from 'puppeteer-core';

const [,, url = 'http://localhost:5173', outfile = '/tmp/opencode/shot.png', waitMs = '6000', actions = ''] = process.argv;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--disable-gpu-sandbox',
    '--window-size=1600,900',
  ],
  defaultViewport: { width: 1600, height: 900 },
});

const page = await browser.newPage();
page.on('console', (msg) => console.log('[console]', msg.type(), msg.text()));
page.on('pageerror', (err) => console.log('[pageerror]', err.message));
page.on('requestfailed', (req) => console.log('[reqfail]', req.url(), req.failure()?.errorText));

await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
await new Promise((r) => setTimeout(r, Number(waitMs)));

for (const action of actions.split(',').map((s) => s.trim()).filter(Boolean)) {
  const [cmd, arg] = action.split(':');
  if (cmd === 'click') { await page.click(arg); }
  else if (cmd === 'key') { await page.keyboard.press(arg); }
  else if (cmd === 'wheel') { await page.mouse.wheel({ deltaY: Number(arg) }); }
  else if (cmd === 'wait') { await new Promise((r) => setTimeout(r, Number(arg))); }
  else if (cmd === 'eval') { await page.evaluate(arg); }
  else if (cmd === 'hold') {
    const [key, ms] = arg.split(':');
    await page.keyboard.down(key);
    await new Promise((r) => setTimeout(r, Number(ms)));
    await page.keyboard.up(key);
  }
  await new Promise((r) => setTimeout(r, 400));
}
await new Promise((r) => setTimeout(r, 500));
await page.screenshot({ path: outfile });
console.log('saved', outfile);
await browser.close();
