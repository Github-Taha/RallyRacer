// Measure CPU vs GPU frame time in the app using the real Intel iGPU.
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:5174/?debug=1';
const angle = process.argv[3] || 'gl-egl';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/chromium', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--use-angle=' + angle, '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__debug !== undefined && window.__debug.renderer !== undefined', { timeout: 90000 });

// confirm which GPU the app is actually using
const gpu = await page.evaluate(() => {
  const gl = window.__debug.renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a',
    timerQuery: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
  };
});
console.log('GPU:', gpu.renderer);
console.log('timerQuery:', gpu.timerQuery, '|', gpu.shadingLanguage);

// instrument: CPU callback time (via rAF wrapper) + GPU time (timer query around render)
await page.evaluate(() => {
  const renderer = window.__debug.renderer;
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  window.__gpuResults = [];
  window.__cpuTimes = [];
  window.__queries = [];
  if (ext) {
    const orig = renderer.render.bind(renderer);
    renderer.render = function (scene, camera) {
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      orig(scene, camera);
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      window.__queries.push(q);
      if (window.__queries.length > 400) window.__queries.shift();
    };
  }
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => origRaf((t) => {
    const t0 = performance.now();
    cb(t);
    window.__cpuTimes.push(performance.now() - t0);
  });
});

// let it run ~6 seconds, then read back
console.log('sampling ~6s of frames…');
const res = await page.evaluate(() => new Promise(resolve => {
  setTimeout(() => {
    const gl = window.__debug.renderer.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const gpu = [];
    let pending = 0;
    for (const q of window.__queries) {
      const available = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE_EXT);
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (available && !disjoint) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT_EXT) / 1e6);
      else if (!available) pending++;
    }
    const cpu = window.__cpuTimes.slice(-120);
    const avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    const min = a => Math.min(...a), max = a => Math.max(...a);
    const info = window.__debug.renderer.info.render;
    resolve({ gpuCount: gpu.length, gpuAvg: avg(gpu), gpuMin: min(gpu), gpuMax: max(gpu),
              cpuAvg: avg(cpu), cpuMin: min(cpu), cpuMax: max(cpu),
              draws: info.calls, tris: info.triangles, pendingQueries: pending });
  }, 6000);
}));
console.log('draw calls:', res.draws, '| triangles:', res.tris);
console.log(`GPU frame time: avg ${res.gpuAvg.toFixed(2)} ms | min ${res.gpuMin?.toFixed(2)} | max ${res.gpuMax?.toFixed(2)}  (${res.gpuCount} samples, ${res.pendingQueries} pending)`);
console.log(`CPU frame time: avg ${res.cpuAvg.toFixed(2)} ms | min ${res.cpuMin?.toFixed(2)} | max ${res.cpuMax?.toFixed(2)}`);
await browser.close();
