// Forced-colors contrast check for the shared navbar (Chromium + WebKit).
// Run: PLAYWRIGHT_BROWSERS_PATH=<dir> node tests/forced-colors.e2e.cjs (needs `playwright`, and `python3 -m http.server`-style static serving is started here).
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/^\/team-website/, '') || '/');
  const f = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  for (const [name, type] of Object.entries({ chromium, webkit })) {
    const b = await type.launch(name === 'chromium' ? { channel: 'chrome' } : {});
    for (const base of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${port}/team-website/`]) {
      for (const page of ['index.html', 'projects.html']) {
        for (const expanded of [false, true]) {
          const c = await b.newContext({ viewport: { width: 360, height: 900 }, forcedColors: 'active' });
          const p = await c.newPage();
          await p.goto(base + page);
          if (expanded) { await p.click('[data-testid=nav-toggle]'); await p.waitForTimeout(450); }
          const m = await p.evaluate(() => {
            const bg = getComputedStyle(document.querySelector('.navbar')).backgroundColor;
            const els = [...document.querySelectorAll('.navbar-brand, .nav-link')].filter((e) => e.offsetParent);
            const icon = getComputedStyle(document.querySelector('.navbar-toggler-icon')).backgroundColor;
            return { bg, icon, text: els.map((e) => [e.textContent.trim(), getComputedStyle(e).color]) };
          });
          const label = `${name} ${base}${page} expanded=${expanded}`;
          const bg = rgb(m.bg);
          assert.ok(m.text.length > 0, `${label}: no navbar text found`);
          for (const [t, col] of m.text) assert.ok(ratio(rgb(col), bg) >= 4.5, `${label}: "${t}" ${col} on ${m.bg}`);
          assert.ok(ratio(rgb(m.icon), bg) >= 3, `${label}: icon ${m.icon} on ${m.bg}`);
          await c.close();
        }
      }
    }
    await b.close();
    console.log(name, 'forced-colors navbar contrast OK');
  }
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
