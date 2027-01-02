// node test-mist-perf.cjs [before|after] [repeat count] [record]
// The before page uses a saved wind.js with the same local application dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(require.resolve('playwright-core', { paths: [__dirname, path.resolve(__dirname, '../01-scene')] }));
const folder = path.join(__dirname, 'outputs');
const output = (name) => path.join(folder, name);
const width = 1440, height = 860;
fs.mkdirSync(folder, { recursive: true });
const before = process.argv[2] === 'before';
const phase = before ? 'before' : 'after';
const runs = +process.argv[3] || 1;
const record = process.argv.includes('record');
const target = before ? output('mist-reference.html') : path.join(__dirname, 'index.html');
if (before) {
  assert(fs.existsSync(output('wind-before.js')), 'Save the baseline wind.js in outputs/wind-before.js before running.');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  fs.writeFileSync(target, html.replace('<head>', '<head><base href="../">')
    .replace('src="wind.js"', 'src="outputs/wind-before.js"')
    .replace(/<link[^>]+href="mist\.css"[^>]*>/g, ''));
}
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const page = await browser.newPage({ offline: true, viewport: { width, height } });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) });
    page.on('requestfailed', r => errors.push(r.url()));
    await page.goto(pathToFileURL(target).href);
    await page.waitForFunction(() => window.labState?.design);
    await page.click('[data-id="EVT-02"]');
    await page.evaluate(() => {
      viewer.model.structure.apply({ span: 115, length: 110, support: "brace" });
      Object.assign(Lab.inputs, { wind: 9, direction: 0, alpha: 0, drive: 110 });
      Lab.sync();
    });
    await page.click('#nav-wind');
    await page.waitForFunction(() => Lab.wind?.frames >= 8);
    const meta = await page.evaluate(() => {
      const gl = Lab.wind.renderer.getContext(), v = gl.getExtension('WEBGL_debug_renderer_info');
      return { gpu: v ? gl.getParameter(v.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        size: [gl.drawingBufferWidth, gl.drawingBufferHeight], density: document.querySelector('#density').value,
        id: Lab.design.id, inputs: Lab.inputs, frame: Lab.design.frame, drag: [Lab.original.drag, Lab.result.drag] };
    });
    const result = { phase, width, height, edge: browser.version(), ...meta, runs: [] };
    console.log(phase, JSON.stringify(result));
    if (!before && fs.existsSync(output('mist-before.json'))) {
      const reference = JSON.parse(fs.readFileSync(output('mist-before.json'), 'utf8'));
      for (const key of ['width','height','edge','gpu','density','id','inputs','frame','drag'])
        assert.deepEqual(result[key], reference[key], 'Baseline mismatch in ' + key);
      assert.deepEqual(reference.benchmark, [960,540]);
    }
    await page.screenshot({ path: output('mist-' + phase + '.png') });
    // Measure exactly the same WebGL viewport, excluding the new external legend.
    const benchmark = await page.addStyleTag({ content: "#windCanvas{width:960px!important;height:540px!important}" });
    await page.waitForFunction(() => Lab.wind.renderer.domElement.width === 960 && Lab.wind.renderer.domElement.height === 540);
    await page.waitForTimeout(450);
    result.benchmark = [960, 540];
    for (let i = 0; i < runs; i++) {
      const run = await page.evaluate(() => new Promise(resolve => {
        let start, last, first;
        const samples = [];
        function tick(now) {
          if (!start) { start = last = now; first = Lab.wind.frames }
          else {
            samples.push(now - last);
            last = now;
          }
          if (now - start < 5000) return requestAnimationFrame(tick);
          const count = Lab.wind.frames - first;
          samples.sort((a, b) => a - b);
          const q = (p) => +samples[Math.floor(p * (samples.length - 1))].toFixed(1);
          resolve({
            count,
            duration: +(now - start).toFixed(1),
            fps: +(1000 * count / (now - start)).toFixed(2),
            p50: q(0.5), p95: q(0.95), max: q(1),
            over50: samples.filter(t => t > 50).length,
            over100: samples.filter(t => t > 100).length,
          });
        }
        requestAnimationFrame(tick);
      }));
      result.runs.push(run);
      console.log(phase, i + 1, JSON.stringify(run));
    }
    fs.writeFileSync(output('mist-' + phase + '.json'), JSON.stringify(result, null, 2));
    await benchmark.evaluate(e => e.remove());
    if (record) {
      // Capture just the live viewport. MediaRecorder is built into Edge and requires no FFmpeg download.
      const frames = [];
      for (const [direction, density] of [[0, 25], [0, 90], [90, 90], [90, 25]]) {
        await page.evaluate(([angle, density]) => {
          for (const [id, value] of [['lab-direction', angle], ['density', density]]) {
            const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input'));
          }
        }, [direction, density]);
        const start = performance.now();
        while (performance.now() - start < 1550) {
          const now = performance.now();
          const data = await page.screenshot({ type: "jpeg", quality: 89 });
          frames.push({ data: data.toString('base64'), ts: now / 1000 });
          const wait = 65 - (performance.now() - now);
          if (wait > 0) await page.waitForTimeout(wait);
        }
      }
      console.log("captured", frames.length);
      assert(frames.length > 4);
      const film = page;
      await film.goto('about:blank');
      const webm = await film.evaluate(async ({ frames, width, height }) => {
        const c = document.createElement('canvas'); c.width = width; c.height = height;
        const ctx = c.getContext('2d'), stream = c.captureStream(30), clips = [];
        const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 4500000 });
        rec.ondataavailable = (e) => clips.push(e.data);
        const done = new Promise(r => rec.onstop = r);
        const image = new Image();
        rec.start();
        const start = performance.now();
        for (let i = 0; i < frames.length; i++) {
          image.src = "data:image/jpeg;base64," + frames[i].data; await image.decode();
          const wait = (frames[i].ts - frames[0].ts) * 1000 + start - performance.now();
          if (wait > 0) await new Promise(r => setTimeout(r, wait));
          ctx.drawImage(image, 0, 0, width, height);
        }
        await new Promise(r => setTimeout(r, 110)); rec.stop(); await done;
        const blob = new Blob(clips); const reader = new FileReader();
        const url = await new Promise(r => { reader.onload = () => r(reader.result); reader.readAsDataURL(blob) });
        return url.split(',')[1];
      }, { frames, width, height });
      fs.writeFileSync(output('mist-' + phase + '.webm'), Buffer.from(webm, 'base64'));
      result.clip = { frames: frames.length, seconds: frames.at(-1).ts - frames[0].ts };
      console.log(result.clip);
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(output('mist-' + phase + '.json'), JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
