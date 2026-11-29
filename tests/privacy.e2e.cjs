// Privacy page e2e (Chromium + WebKit): nav/footer links, no storage, no cookies, same-origin only, no CSP violations.
// Run: node tests/privacy.e2e.cjs (needs `playwright`; serves the repo itself, at / and /team-website/).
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

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const pages = ['index.html', 'team.html', 'projects.html', 'privacy.html'];
  for (const [name, type] of Object.entries({ chromium, webkit })) {
    const b = await type.launch(name === 'chromium' ? { channel: 'chrome' } : {});
    for (const base of [`http://127.0.0.1:${port}/`, `http://127.0.0.1:${port}/team-website/`]) {
      const origin = new URL(base).origin;
      // AC5/AC4: no cookies or storage on any page, no cookie banner, same-origin requests only.
      for (const page of pages) {
        const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
        const p = await c.newPage();
        const urls = [], csp = [];
        p.on('request', (r) => urls.push(r.url()));
        await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => (window.csp = (window.csp || []).concat(e.violatedDirective))));
        await p.goto(base + page);
        await p.waitForLoadState('networkidle');
        assert.deepEqual(await c.cookies(), [], `${name} ${page} cookies`);
        assert.deepEqual(await p.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0], `${name} ${page} storage`);
        assert.ok(urls.every((u) => new URL(u).origin === origin), `${name} ${page} third-party request`);
        assert.equal(await p.evaluate(() => window.csp || []).then((v) => v.length), 0);
        assert.equal(await p.getByText(/cookie/i).filter({ hasText: /accept|consent|banner/i }).count(), 0);
        await c.close();
      }
      // AC6: nav and footer links open privacy.html.
      for (const where of ['Main', 'Footer']) {
        const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
        const p = await c.newPage();
        await p.goto(base);
        await p.getByRole('navigation', { name: where, exact: true }).getByRole('link', { name: 'Privacy', exact: true }).click();
        await p.waitForURL(base + 'privacy.html');
        assert.equal(await p.locator('h1').innerText(), 'Privacy Policy');
        await c.close();
      }
      // Content, link target, no contact method, 24px targets, no horizontal scroll at small widths.
      for (const width of [320, 1280]) {
        const c = await b.newContext({ viewport: { width, height: 900 } });
        const p = await c.newPage();
        await p.goto(base + 'privacy.html');
        const text = await p.locator('main').innerText();
        assert.match(text, /collects no personal data/);
        assert.match(text, /laws of Iowa, United States/);
        assert.match(text, /Last updated: 29 November 2026/);
        assert.doesNotMatch(await p.content(), /mailto:|tel:|<form|@\w+\.\w+/);
        const link = p.getByRole('link', { name: "GitHub's privacy statement" });
        assert.equal(await link.getAttribute('href'), 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement');
        assert.equal(await p.getByRole('heading', { level: 1 }).count(), 1);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const small = await p.locator('main a, footer a').evaluateAll((es) => es.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 24; }).length);
        assert.equal(small, 0, `${name} ${width} small targets`);
        await c.close();
      }
      console.log(name, base, 'ok');
    }
    await b.close();
  }
  server.close();
  console.log('privacy e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
