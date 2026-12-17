// Feedback link (found by role and name, so it also checks the link is exposed to assistive technology) on the Accessibility Statement: 24x24 target, no overlap/clipping, visible focus (WOP-161).
// Run: PLAYWRIGHT_BROWSERS_PATH=<dir> node tests/feedback-target.e2e.cjs (needs `playwright`; serves the repo itself).
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const http = require('http'), fs = require('fs'), path = require('path');

const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const feedbackLink = (page) => page.getByRole('link', { name: 'https://github.com/30wop-labs/team-website/issues' });

const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/accessibility.html`;
  const failures = [];
  for (const [name, type] of Object.entries({ chromium, webkit })) {
    const b = await type.launch(name === 'chromium' ? { channel: 'chrome' } : {});
    for (const width of [360, 768, 1280]) {
      for (const zoom of [1, 2]) {
        // 200% zoom is equivalent to half the CSS-pixel viewport width.
        const p = await b.newPage({ viewport: { width: width / zoom, height: 900 } });
        await p.goto(url);
        const m = await feedbackLink(p).evaluate((a) => {
          const r = a.getBoundingClientRect(), z = 1;
          const para = a.closest('p').getBoundingClientRect();
          const next = a.closest('p').nextElementSibling.getBoundingClientRect();
          return { w: r.width / z, h: r.height / z, inPara: r.left >= para.left - 1 && r.right <= para.right + 1, noOverlapNext: r.bottom <= next.top + 1,
            scroll: document.documentElement.scrollWidth <= innerWidth };
        });
        const ok = m.h >= 24 && m.w >= 24 && m.inPara && m.noOverlapNext && m.scroll;
        if (!ok) failures.push({ name, width, zoom, m });
        await p.close();
      }
    }
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    await p.goto(url);
    const link = feedbackLink(p);
    for (let i = 0; i < 30 && !(await link.evaluate((a) => a === document.activeElement)); i++) await p.keyboard.press(name === 'webkit' ? 'Alt+Tab' : 'Tab');
    const f = await link.evaluate((a) => {
      const s = getComputedStyle(a);
      return { focused: document.activeElement === a, outline: s.outlineColor, width: parseFloat(s.outlineWidth), style: s.outlineStyle, shadow: s.boxShadow, bg: getComputedStyle(document.body).backgroundColor };
    });
    const ring = f.shadow.match(/rgb[a]?\([^)]*\)/);
    const checks = f.focused && f.style !== 'none' && f.width >= 2 && ring && ratio(rgb(ring[0]), rgb(f.bg)) >= 3 && ratio(rgb(f.outline), rgb(ring[0])) >= 3;
    if (!checks) failures.push({ name, focus: f });
    await p.close();
    await b.close();
  }
  server.close();
  console.log(JSON.stringify(failures, null, 2));
  assert.equal(failures.length, 0, 'Feedback link must be >=24x24, not overlap or clip, and show a >=3:1 focus indicator');
})().catch((e) => { console.error(e); process.exit(1); });
