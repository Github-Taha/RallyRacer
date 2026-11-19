// Probe which ANGLE backend headless Chromium uses for the Intel iGPU.
import puppeteer from 'puppeteer-core';

const combos = [
  { label: 'default', args: [] },
  { label: 'gl-egl', args: ['--use-angle=gl-egl'] },
  { label: 'gl', args: ['--use-angle=gl'] },
  { label: 'vulkan', args: ['--use-angle=vulkan'] },
  { label: 'gl-x11', args: ['--use-angle=gl-x11', '--ozone-platform=x11'] },
];

for (const { label, args } of combos) {
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: '/usr/bin/chromium', headless: 'new',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=320,240', ...args],
      defaultViewport: { width: 320, height: 240 },
    });
    const page = await browser.newPage();
    await page.goto('about:blank');
    const info = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
      if (!gl) return { webgl2: false };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const timer = !!gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const out = { webgl2: true, timerQuery: timer };
      if (ext) {
        out.vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
        out.renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      }
      out.version = gl.getParameter(gl.VERSION);
      return out;
    });
    console.log(label.padEnd(8), JSON.stringify(info));
    await browser.close();
  } catch (err) {
    console.log(label.padEnd(8), 'FAILED:', String(err).slice(0, 120));
    await browser?.close().catch(() => {});
  }
}
